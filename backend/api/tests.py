from django.test import SimpleTestCase
from .risk import wind_level, rain_level, snow_level, classify, summarize, rank


class RiskTests(SimpleTestCase):
    def test_wind_boundaries(self):
        cases = [
            (24.9, "low"),
            (25, "moderate"),
            (34.9, "moderate"),
            (35, "high"),
            (44.9, "high"),
            (45, "severe"),
            (54.9, "severe"),
            (55, "no_travel"),
        ]
        for v, e in cases:
            self.assertEqual(wind_level(v), e, v)

    def test_load_rules(self):
        self.assertEqual(wind_level(50, 30000), "severe")
        self.assertEqual(wind_level(50, 30001), "no_travel")
        self.assertEqual(wind_level(40, 40000), "high")
        self.assertEqual(wind_level(40, 40001), "severe")
        self.assertEqual(wind_level(60, 0), "no_travel")

    def test_rain_snow(self):
        self.assertEqual(rain_level(0.09), "low")
        self.assertEqual(rain_level(0.10), "moderate")
        self.assertEqual(rain_level(0.25), "high")
        self.assertEqual(rain_level(0.50), "severe")
        self.assertEqual(rain_level(1.00), "severe")
        self.assertEqual(rain_level(1.01), "no_travel")
        self.assertEqual(snow_level(0.49), "low")
        self.assertEqual(snow_level(0.5), "moderate")
        self.assertEqual(snow_level(1.0), "high")
        self.assertEqual(snow_level(2.0), "severe")
        self.assertEqual(snow_level(3.0), "severe")
        self.assertEqual(snow_level(3.01), "no_travel")

    def test_max_factor(self):
        self.assertEqual(classify(10, 0.6, 0), ("severe", "rain"))

    def test_rank_eligibility(self):
        def r(label, nt, sev, high, avg, dur):
            return {
                "label": label,
                "duration_min": dur,
                "summary": {
                    "eligible": nt == 0,
                    "no_travel_mi": nt,
                    "severe_mi": sev,
                    "high_mi": high,
                    "avg_risk": avg,
                },
            }

        ranked = rank([r("A", 25, 0, 0, 1, 100), r("B", 0, 50, 0, 2, 200)])
        self.assertEqual(ranked[0]["label"], "B")

    def test_summarize_weighted(self):
        s = summarize(
            [{"segment_mi": 25, "risk": "low"}, {"segment_mi": 5, "risk": "severe"}]
        )
        self.assertEqual(s["severe_mi"], 5)
        self.assertAlmostEqual(s["avg_risk"], (25 + 20) / 30, places=3)


from unittest.mock import patch, MagicMock
from django.test import override_settings
from . import services


class RoutingTests(SimpleTestCase):
    def setUp(self):
        services._cache.clear()

    def _resp(self, code, features=None):
        r = MagicMock(status_code=code, text="err")
        r.json.return_value = {"features": features or []}
        return r

    def _feat(self, off=0):
        return {
            "properties": {"summary": {"distance": 100 + off, "duration": 3600}},
            "geometry": {
                "coordinates": [[-96 + off, 32], [-95 + off, 33], [-94 + off, 34]]
            },
        }

    @override_settings(ORS_API_KEY="")
    def test_missing_key_no_osrm(self):
        with self.assertRaises(services.RoutingUnavailable):
            services._ors_routes({"lat": 32, "lon": -96}, {"lat": 41, "lon": -87})

    @override_settings(ORS_API_KEY="x")
    def test_ors_endpoint_and_3_routes(self):
        with patch(
            "api.services.requests.post",
            return_value=self._resp(
                200, [self._feat(0), self._feat(0.1), self._feat(0.2)]
            ),
        ) as post:
            routes = services._ors_routes(
                {"lat": 32, "lon": -96}, {"lat": 41, "lon": -87}
            )
        self.assertEqual(len(routes), 3)
        self.assertIn(
            "api.heigit.org/openrouteservice/v2/directions/driving-hgv",
            post.call_args[0][0],
        )

    @override_settings(ORS_API_KEY="x")
    def test_quota_and_invalid_key(self):
        for code in (401, 403, 429):
            with patch("api.services.requests.post", return_value=self._resp(code)):
                with self.assertRaises(services.RoutingUnavailable):
                    services._ors_routes(
                        {"lat": 32, "lon": -96}, {"lat": 41, "lon": -87}
                    )

    @override_settings(ORS_API_KEY="x")
    def test_duplicate_geometry_deduped(self):
        with patch(
            "api.services.requests.post",
            return_value=self._resp(200, [self._feat(0), self._feat(0)]),
        ):
            self.assertEqual(
                len(
                    services._ors_routes(
                        {"lat": 32, "lon": -96}, {"lat": 41, "lon": -87}
                    )
                ),
                1,
            )

    def test_checkpoint_segment_sum(self):
        route = {
            "distance_mi": 100,
            "duration_min": 100,
            "geometry": [[32, -96], [33, -95], [34, -94]],
        }
        pts = services.sample(route, 25)
        self.assertAlmostEqual(sum(p["segment_mi"] for p in pts), 100, delta=1)

    def test_unknown_weather(self):
        from .risk import summarize

        s = summarize([{"segment_mi": 25, "risk": None}])
        self.assertFalse(s["eligible"])

    @override_settings(ORS_API_KEY="x")
    def test_long_distance_strategy_routes(self):
        # alternatives 400 (100km limit) then 3 strategy calls with distinct geometry
        responses = [
            self._resp(400),
            self._resp(200, [self._feat(0)]),
            self._resp(200, [self._feat(0.1)]),
            self._resp(200, [self._feat(0.2)]),
        ]
        with patch("api.services.requests.post", side_effect=responses) as post:
            routes = services._ors_routes(
                {"lat": 32, "lon": -96}, {"lat": 41, "lon": -87}
            )
        self.assertEqual(len(routes), 3)
        self.assertEqual(post.call_count, 4)
        self.assertEqual(
            [r["strategy"] for r in routes],
            ["recommended", "shortest", "avoid highways"],
        )


class DistinctnessTests(SimpleTestCase):
    def _route(self, pts, strategy="x"):
        return {
            "geometry": pts,
            "strategy": strategy,
            "distance_mi": 100,
            "duration_min": 100,
        }

    def test_overlap_identical_and_disjoint(self):
        a = self._route([[32 + i * 0.1, -96] for i in range(20)])
        b = self._route([[32 + i * 0.1, -96] for i in range(20)])
        c = self._route([[40 + i * 0.1, -80] for i in range(20)])
        self.assertEqual(services.route_overlap(a, b), 1.0)
        self.assertEqual(services.route_overlap(a, c), 0.0)

    def test_near_identical_rejected(self):
        a = self._route([[32 + i * 0.1, -96] for i in range(50)])
        near = self._route([[32 + i * 0.1, -96] for i in range(50)])
        far = self._route([[40 + i * 0.1, -80] for i in range(50)])
        self.assertEqual(len(services._select_distinct([a, near, far], 3)), 2)

    def test_select_most_diverse_three(self):
        a = self._route([[32 + i * 0.1, -96] for i in range(20)], "recommended")
        similar = self._route([[32 + i * 0.1, -95.9] for i in range(20)], "shortest")
        far1 = self._route([[40 + i * 0.1, -80] for i in range(20)], "avoid highways")
        far2 = self._route([[45 + i * 0.1, -70] for i in range(20)], "avoid tollways")
        chosen = services._select_distinct([a, similar, far1, far2], 3)
        self.assertEqual(len(chosen), 3)
        self.assertEqual(chosen[0]["strategy"], "recommended")
        self.assertIn("avoid highways", [r["strategy"] for r in chosen])


class RouteCountIntegrationTests(SimpleTestCase):
    def setUp(self):
        services._cache.clear()

    # Full plan_trip flow with routing + weather mocked (mock data only in tests):
    # verifies 1-, 2- and 3-route responses, warnings, meta and recommendation.
    def _route(self, off, strategy):
        return {
            "distance_mi": 100.0,
            "duration_min": 120.0,
            "strategy": strategy,
            "provider": f"OpenRouteService (HeiGIT) driving-hgv ({strategy})",
            "geometry": [[32 + off + i * 0.1, -96 + off] for i in range(20)],
        }

    def _plan(self, n):
        from datetime import datetime, timezone

        routes = [self._route(i * 2, f"s{i}") for i in range(n)]

        # weather(): one series per checkpoint; hourly calm weather for 7 days
        def fake_weather(points, **kw):
            times = [
                f"2026-12-{d:02d}T{h:02d}:00" for d in range(27, 34) for h in range(24)
            ]
            return [
                {
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [10] * len(times),
                        "wind_gusts_10m": [15] * len(times),
                        "rain": [0.0] * len(times),
                        "snowfall": [0.0] * len(times),
                    }
                }
                for _ in points
            ]

        with patch.object(services, "_ors_routes", return_value=routes), patch.object(
            services, "weather", side_effect=fake_weather
        ):
            return services.plan_trip(
                {"lat": 32, "lon": -96},
                {"lat": 34, "lon": -94},
                datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                35000,
                50,
            )

    def test_one_route_response(self):
        d = self._plan(1)
        self.assertEqual(len(d["routes"]), 1)
        self.assertEqual(d["meta"]["route_count"], 1)
        self.assertEqual(d["meta"]["route_count_requested"], 3)
        self.assertTrue(
            any("Only 1 genuine HGV route" in w for w in d["meta"]["warnings"])
        )
        self.assertEqual(d["recommended_route_id"], 0)

    def test_two_route_response(self):
        d = self._plan(2)
        self.assertEqual(len(d["routes"]), 2)
        self.assertEqual(d["meta"]["route_count"], 2)
        self.assertTrue(
            any(
                "Only 2 distinct genuine HGV routes" in w for w in d["meta"]["warnings"]
            )
        )
        self.assertEqual(len(d["meta"]["pairwise_overlap"]), 1)

    def test_three_route_response(self):
        d = self._plan(3)
        self.assertEqual(len(d["routes"]), 3)
        self.assertEqual(d["meta"]["route_count"], 3)
        self.assertFalse(any("Only" in w for w in d["meta"]["warnings"]))
        self.assertEqual(len(d["meta"]["pairwise_overlap"]), 3)
        for r in d["routes"]:
            self.assertIn("driving-hgv", r["provider"])
            self.assertTrue(r["strategy"])
            self.assertEqual(len(r["hourly_risk"][0]), 49)  # 0-48h slider frames
            self.assertTrue(all(c["risk"] == "low" for c in r["checkpoints"]))

    def test_high_overlap_pair_flagged(self):
        from datetime import datetime, timezone

        a = self._route(0, "recommended")
        b = self._route(0.001, "shortest")
        c = self._route(4, "avoid highways")

        def fake_weather(points, **kw):
            times = [
                f"2026-12-{d:02d}T{h:02d}:00" for d in range(27, 34) for h in range(24)
            ]
            return [
                {
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [10] * len(times),
                        "wind_gusts_10m": [15] * len(times),
                        "rain": [0.0] * len(times),
                        "snowfall": [0.0] * len(times),
                    }
                }
                for _ in points
            ]

        with patch.object(
            services, "_ors_routes", return_value=[a, b, c]
        ), patch.object(services, "weather", side_effect=fake_weather):
            d = services.plan_trip(
                {"lat": 32, "lon": -96},
                {"lat": 34, "lon": -94},
                datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                0,
                50,
            )
        self.assertTrue(
            any("share" in w and "corridor" in w for w in d["meta"]["warnings"])
        )

    @override_settings(ORS_API_KEY="x")
    def test_native_duplicate_alternatives_filled_by_strategy(self):
        # Dallas-Fort Worth pattern: native alternatives contain a near-duplicate,
        # so only 2 distinct; strategy pool must fill a genuine third HGV route.
        def resp(code, features=None):
            r = MagicMock(status_code=code, text="err")
            r.json.return_value = {"features": features or []}
            return r

        def feat(off):
            return {
                "properties": {"summary": {"distance": 32 + off, "duration": 2400}},
                "geometry": {
                    "coordinates": [
                        [-96.8, 32.7 + off],
                        [-97.0, 32.75 + off],
                        [-97.33, 32.75 + off],
                    ]
                },
            }

        responses = [
            resp(200, [feat(0), feat(0), feat(0.5)]),  # alt: dup + distinct
            resp(200, [feat(0)]),  # recommended = dup
            resp(200, [feat(0)]),  # shortest = dup
            resp(200, [feat(1.0)]),
        ]  # avoid highways = new corridor
        with patch("api.services.requests.post", side_effect=responses):
            routes = services._ors_routes(
                {"lat": 32.7, "lon": -96.8}, {"lat": 32.75, "lon": -97.33}
            )
        self.assertEqual(len(routes), 3)
        self.assertIn("avoid highways", [r["strategy"] for r in routes])


class HeatmapLayerAndEtaTests(SimpleTestCase):
    def test_layers_use_own_variable(self):
        from .risk import layer_scores

        # Calm wind, severe rain, low snow: layers must genuinely differ.
        self.assertEqual(
            layer_scores(10, 0.6, 0.1), {"combined": 4, "wind": 1, "rain": 4, "snow": 1}
        )
        self.assertEqual(
            layer_scores(40, 0.0, 2.5), {"combined": 4, "wind": 3, "rain": 1, "snow": 4}
        )

    def test_wind_layer_load_adjusted(self):
        from .risk import layer_scores

        self.assertEqual(
            layer_scores(50, 0, 0, 30000)["wind"], 4
        )  # severe, exact 30k no trigger
        self.assertEqual(layer_scores(50, 0, 0, 30001)["wind"], 5)  # no travel >30k
        self.assertEqual(layer_scores(50, 0, 0, 35000)["combined"], 5)
        self.assertEqual(layer_scores(40, 0, 0, 40000)["wind"], 3)
        self.assertEqual(layer_scores(40, 0, 0, 40001)["wind"], 4)
        # Load never changes rain/snow layers
        self.assertEqual(layer_scores(10, 0.6, 2.5, 45000)["rain"], 4)
        self.assertEqual(layer_scores(10, 0.6, 2.5, 45000)["snow"], 4)

    def test_unknown_layer_never_low(self):
        from .risk import layer_scores, classify

        self.assertEqual(
            layer_scores(None, 0, 0), {"combined": 0, "wind": 0, "rain": 1, "snow": 1}
        )
        self.assertEqual(layer_scores(10, None, None)["combined"], 0)
        self.assertEqual(classify(None, 0, 0), (None, None))

    def _eta_plan(self, load=0):
        from datetime import datetime, timezone, timedelta

        route = {
            "distance_mi": 100.0,
            "duration_min": 120.0,
            "strategy": "recommended",
            "provider": "OpenRouteService (HeiGIT) driving-hgv (recommended)",
            "geometry": [[32 + i * 0.1, -96] for i in range(20)],
        }
        base = datetime(2026, 12, 27, tzinfo=timezone.utc)
        times = [
            (base + timedelta(hours=h)).strftime("%Y-%m-%dT%H:00")
            for h in range(24 * 7)
        ]

        # Wind rises by hour of day: 08:00=10 low, 09:00=30 moderate, 10:00=50 severe.
        # Rain constant severe, snow low -> layers differ at every frame.
        def fake_weather(points, **kw):
            return [
                {
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [
                            (
                                10 + 20 * max(0, int(t[11:13]) - 8)
                                if int(t[11:13]) >= 8
                                else 10
                            )
                            for t in times
                        ],
                        "wind_gusts_10m": [15] * len(times),
                        "rain": [0.6] * len(times),
                        "snowfall": [0.1] * len(times),
                    }
                }
                for _ in points
            ]

        with patch.object(services, "_ors_routes", return_value=[route]), patch.object(
            services, "weather", side_effect=fake_weather
        ):
            return services.plan_trip(
                {"lat": 32, "lon": -96},
                {"lat": 34, "lon": -94},
                datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                load,
                50,
            )

    def test_eta_view_checkpoint_matching(self):
        d = self._eta_plan()
        r = d["routes"][0]
        cps = r["checkpoints"]
        self.assertEqual([c["distance_mi"] for c in cps], [0.0, 50.0, 100.0])
        # ETA weather: 08:00/09:00/10:00 wind 10/30/50, rain severe drives combined
        self.assertEqual([c["wind_mph"] for c in cps], [10, 30, 50])
        self.assertEqual([c["risk_layers"]["wind"] for c in cps], [1, 2, 4])
        self.assertTrue(all(c["risk_layers"]["rain"] == 4 for c in cps))
        self.assertTrue(all(c["risk_layers"]["snow"] == 1 for c in cps))
        self.assertEqual(
            [c["weather_timestamp"] for c in cps],
            [
                "2026-12-28T08:00:00+00:00",
                "2026-12-28T09:00:00+00:00",
                "2026-12-28T10:00:00+00:00",
            ],
        )
        # Hourly frames are departure-anchored and differ from ETA at later checkpoints:
        # frame 0 (08:00) wind low for every checkpoint; frame 2 (10:00) wind severe.
        self.assertEqual(r["hourly_layers"]["wind"][2][0], 1)
        self.assertEqual(r["hourly_layers"]["wind"][2][2], 4)
        self.assertEqual(r["hourly_values"]["wind_mph"][2][0], 10)
        self.assertEqual(r["hourly_values"]["rain_in_hr"][0][0], 0.6)
        for layer in ("combined", "wind", "rain", "snow"):
            self.assertEqual(len(r["hourly_layers"][layer]), 3)
            self.assertTrue(all(len(row) == 49 for row in r["hourly_layers"][layer]))
        self.assertEqual(
            r["hourly_risk"], r["hourly_layers"]["combined"]
        )  # back-compat

    def test_eta_load_adjusted_combined(self):
        d = self._eta_plan(load=35000)
        cps = d["routes"][0]["checkpoints"]
        self.assertEqual(cps[2]["risk_layers"]["wind"], 5)  # 50mph + >30k lb
        self.assertEqual(cps[2]["risk"], "no_travel")

    def test_unknown_forecast_frames(self):
        from datetime import datetime, timezone, timedelta

        route = {
            "distance_mi": 100.0,
            "duration_min": 120.0,
            "strategy": "recommended",
            "provider": "OpenRouteService (HeiGIT) driving-hgv (recommended)",
            "geometry": [[32 + i * 0.1, -96] for i in range(20)],
        }

        def fake_weather(points, **kw):  # forecast ends before departure
            times = ["2026-12-27T00:00"]
            return [
                {
                    "hourly": {
                        "time": times,
                        "wind_speed_10m": [10],
                        "wind_gusts_10m": [15],
                        "rain": [0.0],
                        "snowfall": [0.0],
                    }
                }
                for _ in points
            ]

        with patch.object(services, "_ors_routes", return_value=[route]), patch.object(
            services, "weather", side_effect=fake_weather
        ):
            d = services.plan_trip(
                {"lat": 32, "lon": -96},
                {"lat": 34, "lon": -94},
                datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                0,
                50,
            )
        r = d["routes"][0]
        self.assertTrue(
            all(
                c["risk"] is None and c["weather_timestamp"] is None
                for c in r["checkpoints"]
            )
        )
        self.assertTrue(
            all(
                v == 0
                for layer in r["hourly_layers"].values()
                for row in layer
                for v in row
            )
        )
        self.assertFalse(r["summary"]["eligible"])


class WeatherResilienceTests(SimpleTestCase):
    def setUp(self):
        services._cache.clear()

    def _wx_resp(self, code, n=1):
        r = MagicMock(status_code=code, headers={})
        r.json.return_value = [
            {
                "hourly": {
                    "time": ["2026-12-28T08:00"],
                    "wind_speed_10m": [10],
                    "wind_gusts_10m": [15],
                    "rain": [0.0],
                    "snowfall": [0.0],
                }
            }
            for _ in range(n)
        ]
        return r

    def test_weather_batches_25_and_exact_hours(self):
        from datetime import datetime, timezone, timedelta

        pts = [{"lat": 32 + i * 0.1, "lon": -96} for i in range(150)]
        with patch(
            "api.services.requests.get",
            side_effect=lambda *a, **k: self._wx_resp(
                200, len(k["params"]["latitude"].split(","))
            ),
        ) as get:
            out = services.weather(
                pts,
                start=datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, 9, tzinfo=timezone.utc),
            )
        self.assertEqual(len(out), 150)
        self.assertEqual(get.call_count, 6)  # 25-location chunks, reduced vs 100
        params = get.call_args_list[0][1]["params"]
        self.assertEqual(params["start_hour"], "2026-12-28T08:00")
        self.assertEqual(
            params["end_hour"], "2026-12-30T11:00"
        )  # +1h: precip hour covering last ETA
        self.assertNotIn("forecast_days", params)
        self.assertNotIn("start_date", params)
        self.assertLessEqual(len(params["latitude"].split(",")), 25)

    def test_weather_cache_reuse(self):
        from datetime import datetime, timezone

        pts = [{"lat": 32.0, "lon": -96.0}, {"lat": 32.0, "lon": -96.0}]
        kw = dict(
            start=datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
            end=datetime(2026, 12, 30, tzinfo=timezone.utc),
        )
        with patch(
            "api.services.requests.get", return_value=self._wx_resp(200, 1)
        ) as get:
            services.weather(pts, **kw)
            services.weather(pts, **kw)
        self.assertEqual(get.call_count, 1)  # deduped + cached

    def test_weather_429_retry_then_success(self):
        from datetime import datetime, timezone

        with patch(
            "api.services.requests.get",
            side_effect=[self._wx_resp(429), self._wx_resp(200, 1)],
        ) as get, patch("api.services.time.sleep"):
            out = services.weather(
                [{"lat": 32, "lon": -96}],
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, tzinfo=timezone.utc),
            )
        self.assertEqual(get.call_count, 2)
        self.assertFalse(out[0].get("_unavailable"))

    def test_weather_429_graceful_unknown_not_crash(self):
        from datetime import datetime, timezone

        # Both providers down -> Unknown, never crash, never Low.
        with patch("api.services.requests.get", return_value=self._wx_resp(429)), patch(
            "api.services.time.sleep"
        ):
            out = services.weather(
                [{"lat": 32, "lon": -96}],
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, tzinfo=timezone.utc),
            )
        self.assertTrue(out[0]["_unavailable"])
        self.assertIsNone(
            services.at_hour(out[0], datetime(2026, 12, 28, 8, tzinfo=timezone.utc))
        )

    def test_weather_429_falls_back_to_met_norway(self):
        from datetime import datetime, timezone

        met = MagicMock(status_code=200, headers={})
        met.json.return_value = {
            "properties": {
                "timeseries": [
                    {
                        "time": "2026-12-28T08:00:00Z",
                        "data": {
                            "instant": {"details": {"wind_speed": 10.0}},
                            "next_1_hours": {
                                "summary": {"symbol_code": "snow"},
                                "details": {"precipitation_amount": 2.54},
                            },
                        },
                    }
                ]
            }
        }

        def fake_get(url, **kw):
            return met if "met.no" in url else self._wx_resp(429)

        with patch("api.services.requests.get", side_effect=fake_get), patch(
            "api.services.time.sleep"
        ):
            out = services.weather(
                [{"lat": 32, "lon": -96}],
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, tzinfo=timezone.utc),
            )
        self.assertEqual(out[0]["_provider"], "MET Norway")
        vals = services.at_hour(out[0], datetime(2026, 12, 28, 8, tzinfo=timezone.utc))
        self.assertAlmostEqual(vals[0], 22.37, places=1)  # 10 m/s -> mph
        self.assertEqual(vals[2], 0.0)  # snow symbol: no rain
        self.assertAlmostEqual(
            vals[3], 1.0, places=2
        )  # 2.54mm liquid -> 1in snow at 10:1

    def test_weather_grid_dedupe_reduces_calls(self):
        from datetime import datetime, timezone

        # Checkpoints on overlapping routes within one 0.1-degree cell share weather.
        pts = [
            {"lat": 32.71, "lon": -96.79},
            {"lat": 32.74, "lon": -96.82},
            {"lat": 32.68, "lon": -96.76},
        ]
        with patch(
            "api.services.requests.get", return_value=self._wx_resp(200, 1)
        ) as get:
            out = services.weather(
                pts,
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, tzinfo=timezone.utc),
            )
        self.assertEqual(len(out), 3)
        self.assertEqual(get.call_count, 1)
        self.assertEqual(len(get.call_args[1]["params"]["latitude"].split(",")), 1)

    def test_geocode_denver_exact_first(self):
        r = MagicMock(status_code=200, headers={})
        r.json.return_value = {
            "results": [
                {
                    "name": "Denver City",
                    "admin1": "Texas",
                    "country": "United States",
                    "latitude": 32.96,
                    "longitude": -102.83,
                },
                {
                    "name": "Denver",
                    "admin1": "Colorado",
                    "country": "United States",
                    "latitude": 39.74,
                    "longitude": -104.99,
                },
            ]
        }
        with patch("api.services.requests.get", return_value=r):
            out = services.geocode("Denver")
        self.assertEqual(out[0]["label"], "Denver, Colorado, United States")

    def test_geocode_photon_fallback(self):
        om = MagicMock(status_code=200, headers={})
        om.json.return_value = {"results": []}
        ph = MagicMock(status_code=200, headers={})
        ph.json.return_value = {
            "features": [
                {
                    "properties": {
                        "name": "Denver",
                        "state": "Colorado",
                        "country": "United States",
                    },
                    "geometry": {"coordinates": [-104.99, 39.74]},
                }
            ]
        }
        with patch("api.services.requests.get", side_effect=[om, ph]):
            out = services.geocode("Denver")
        self.assertEqual(out[0]["label"], "Denver, Colorado, United States")


class SpacingAndUnknownBannerTests(SimpleTestCase):
    def test_spacing_25_honored_no_mile_before_destination(self):
        route = {
            "distance_mi": 926.0,
            "duration_min": 1000,
            "geometry": [[32, -96], [37, -92], [41.87, -87.62]],
        }
        pts = services.sample(route, 25)
        dists = [p["distance_mi"] for p in pts]
        self.assertEqual(dists[:4], [0.0, 25.0, 50.0, 75.0])
        self.assertEqual(dists[-1], 926.0)
        gaps = [round(b - a, 1) for a, b in zip(dists, dists[1:])]
        self.assertTrue(all(g >= 12.5 for g in gaps), gaps)  # no 925->926 stub
        self.assertTrue(all(g <= 37.5 for g in gaps), gaps)
        self.assertAlmostEqual(sum(p["segment_mi"] for p in pts), 926.0, delta=1)

    def test_spacing_10_and_50(self):
        route = {
            "distance_mi": 100.0,
            "duration_min": 100,
            "geometry": [[32, -96], [33, -95], [34, -94]],
        }
        self.assertEqual(
            [p["distance_mi"] for p in services.sample(route, 10)][:3],
            [0.0, 10.0, 20.0],
        )
        self.assertEqual(
            [p["distance_mi"] for p in services.sample(route, 50)], [0.0, 50.0, 100.0]
        )

    def _plan_wx(self, wx):
        from datetime import datetime, timezone

        route = {
            "distance_mi": 100.0,
            "duration_min": 120.0,
            "strategy": "recommended",
            "provider": "OpenRouteService (HeiGIT) driving-hgv (recommended)",
            "geometry": [[32 + i * 0.1, -96] for i in range(20)],
        }
        with patch.object(services, "_ors_routes", return_value=[route]), patch.object(
            services, "weather", side_effect=lambda points, **kw: [wx() for _ in points]
        ):
            return services.plan_trip(
                {"lat": 32, "lon": -96},
                {"lat": 34, "lon": -94},
                datetime(2026, 12, 28, 8, tzinfo=timezone.utc),
                0,
                25,
            )

    def test_unknown_weather_is_not_no_travel_banner(self):
        d = self._plan_wx(lambda: {"hourly": {"time": []}, "_unavailable": True})
        joined = " ".join(d["meta"]["warnings"])
        self.assertEqual(d["meta"]["recommendation_status"], "provisional_unknown")
        self.assertEqual(d["meta"]["checkpoint_spacing_mi"], 25)
        self.assertNotIn("every route has No Travel", joined)
        self.assertIn("not No Travel", joined)
        self.assertIn("NOT a certified safe recommendation", d["explanation"])
        self.assertEqual(d["routes"][0]["summary"]["no_travel_mi"], 0)
        self.assertGreater(d["routes"][0]["summary"]["unknown_mi"], 0)
        self.assertEqual(d["routes"][0]["summary"]["eligibility"], "unknown_weather")

    def test_real_no_travel_banner(self):
        times = [
            f"2026-12-{day:02d}T{h:02d}:00" for day in range(27, 31) for h in range(24)
        ]
        d = self._plan_wx(
            lambda: {
                "hourly": {
                    "time": times,
                    "wind_speed_10m": [60] * len(times),
                    "wind_gusts_10m": [70] * len(times),
                    "rain": [0.0] * len(times),
                    "snowfall": [0.0] * len(times),
                }
            }
        )
        self.assertEqual(d["meta"]["recommendation_status"], "none_no_travel")
        self.assertIn("every route has No Travel", " ".join(d["meta"]["warnings"]))
        self.assertEqual(d["routes"][0]["summary"]["eligibility"], "no_travel")


class CircuitBreakerAndRouteCacheTests(SimpleTestCase):
    def setUp(self):
        services._cache.clear()

    def test_openmeteo_429_circuit_breaker(self):
        from datetime import datetime, timezone

        pts = [{"lat": 30 + i * 0.2, "lon": -96} for i in range(75)]  # 3 chunks of 25
        met = MagicMock(status_code=200, headers={})
        met.json.return_value = {
            "properties": {
                "timeseries": [
                    {
                        "time": "2026-12-28T08:00:00Z",
                        "data": {
                            "instant": {"details": {"wind_speed": 5.0}},
                            "next_1_hours": {
                                "summary": {"symbol_code": "clearsky_day"},
                                "details": {"precipitation_amount": 0.0},
                            },
                        },
                    }
                ]
            }
        }
        om_calls = []

        def fake_get(url, **kw):
            if "met.no" in url:
                return met
            om_calls.append(url)
            return MagicMock(status_code=429, headers={})

        with patch("api.services.requests.get", side_effect=fake_get), patch(
            "api.services.time.sleep"
        ):
            out = services.weather(
                pts,
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 30, tzinfo=timezone.utc),
            )
        self.assertEqual(len(om_calls), 2)  # first chunk + 1 retry, then breaker trips
        self.assertTrue(all(v.get("_provider") == "MET Norway" for v in out))

    @override_settings(ORS_API_KEY="x")
    def test_ors_routes_cached(self):
        feat = {
            "properties": {"summary": {"distance": 100, "duration": 3600}},
            "geometry": {"coordinates": [[-96, 32], [-95, 33], [-94, 34]]},
        }
        resp = MagicMock(status_code=200, text="")
        resp.json.return_value = {"features": [feat]}
        with patch("api.services.requests.post", return_value=resp) as post:
            a = services._ors_routes({"lat": 32, "lon": -96}, {"lat": 34, "lon": -94})
            first = post.call_count
            b = services._ors_routes({"lat": 32, "lon": -96}, {"lat": 34, "lon": -94})
        self.assertEqual(len(a), 1)
        self.assertGreater(first, 0)
        self.assertEqual(post.call_count, first)  # second plan: cache, no ORS calls


class ReviewFixTests(SimpleTestCase):
    def _route(self, eligible, no_travel, unknown, severe, high, avg, dur):
        return {
            "duration_min": dur,
            "summary": {
                "eligible": eligible,
                "no_travel_mi": no_travel,
                "unknown_mi": unknown,
                "severe_mi": severe,
                "high_mi": high,
                "avg_risk": avg,
            },
        }

    def test_rank_eligible_order_and_ineligible_no_travel_then_unknown(self):
        from api.risk import rank

        e_slow = self._route(True, 0, 0, 0, 0, 1, 500)
        e_fast = self._route(True, 0, 0, 0, 0, 1, 400)
        e_severe = self._route(True, 0, 0, 5, 0, 1, 100)
        i_unknown = self._route(
            False, 0, 50, 0, 0, 1, 100
        )  # no No Travel, much Unknown
        i_no_travel = self._route(False, 10, 0, 0, 0, 1, 100)  # some No Travel
        i_less_unknown = self._route(False, 0, 5, 99, 99, 5, 999)
        ranked = rank(
            [i_no_travel, e_severe, i_unknown, e_slow, i_less_unknown, e_fast]
        )
        self.assertEqual(
            ranked, [e_fast, e_slow, e_severe, i_less_unknown, i_unknown, i_no_travel]
        )

    def test_summarize_zero_segment_no_travel_and_unknown_ineligible(self):
        from api.risk import summarize, classify

        base = [{"segment_mi": 50, "risk": "low"}]
        self.assertFalse(
            summarize(base + [{"segment_mi": 0, "risk": "no_travel"}])["eligible"]
        )
        self.assertEqual(
            summarize(base + [{"segment_mi": 0, "risk": "no_travel"}])["eligibility"],
            "no_travel",
        )
        self.assertFalse(
            summarize(base + [{"segment_mi": 0, "risk": None}])["eligible"]
        )
        self.assertEqual(
            summarize(base + [{"segment_mi": 0, "risk": None}])["eligibility"],
            "unknown_weather",
        )
        # Known No Travel survives a missing variable; otherwise missing = Unknown.
        self.assertEqual(classify(60, None, None), ("no_travel", "wind"))
        self.assertEqual(classify(None, 2.0, None), ("no_travel", "rain"))
        self.assertEqual(classify(10, None, 0), (None, None))

    def test_openmeteo_showers_and_preceding_precip_hour(self):
        from datetime import datetime, timezone

        series = {
            "hourly": {
                "time": ["2026-12-28T08:00", "2026-12-28T09:00"],
                "wind_speed_10m": [10, 20],
                "wind_gusts_10m": [15, 25],
                "rain": [0.0, 0.30],
                "showers": [0.0, 0.25],
                "snowfall": [0.0, 0.4],
            }
        }
        # ETA 08:30 is covered by precipitation timestamped 09:00 (preceding hour);
        # rain total = rain + showers = 0.55 in/hr.
        vals = services.at_hour(
            series, datetime(2026, 12, 28, 8, 30, tzinfo=timezone.utc)
        )
        self.assertEqual(vals[0], 10)
        self.assertAlmostEqual(vals[2], 0.55)
        self.assertEqual(vals[3], 0.4)
        # Exact hour uses that timestamp (covers the hour ending then).
        vals = services.at_hour(
            series, datetime(2026, 12, 28, 8, 0, tzinfo=timezone.utc)
        )
        self.assertEqual(vals[2], 0.0)
        # Request asks Open-Meteo for showers.
        with patch(
            "api.services.requests.get",
            return_value=MagicMock(
                status_code=200, headers={}, json=lambda: {"hourly": {"time": []}}
            ),
        ) as get:
            services._cache.clear()
            services.weather(
                [{"lat": 32, "lon": -96}],
                start=datetime(2026, 12, 28, tzinfo=timezone.utc),
                end=datetime(2026, 12, 29, tzinfo=timezone.utc),
            )
        self.assertIn("showers", get.call_args[1]["params"]["hourly"])

    @override_settings(ORS_API_KEY="test-key")
    def test_failed_extra_ors_call_keeps_routes_found(self):
        services._cache.clear()
        feat = {
            "properties": {"summary": {"distance": 100, "duration": 3600}},
            "geometry": {"coordinates": [[-96, 32], [-95, 33], [-94, 34]]},
        }
        ok = MagicMock(status_code=200, text="")
        ok.json.return_value = {"features": [feat]}
        calls = {"n": 0}

        def fake_post(url, **kw):
            calls["n"] += 1
            if calls["n"] == 1:
                return MagicMock(status_code=400, text="alternatives too long")
            if calls["n"] == 2:
                return ok
            raise services.requests.ConnectionError("boom")

        with patch("api.services.requests.post", side_effect=fake_post):
            routes = services._ors_routes_uncached(
                {"lat": 32, "lon": -96}, {"lat": 34, "lon": -94}
            )
        self.assertEqual(len(routes), 1)


class CorsAndOverlapRegressionTests(SimpleTestCase):
    @override_settings(
        CORS_ALLOW_ALL_ORIGINS=False,
        CORS_ALLOWED_ORIGINS=["https://routecast-ahtasham.onrender.com"],
        ALLOWED_HOSTS=["testserver"],
    )
    def test_cors_only_frontend_origin(self):
        from django.test import Client

        client = Client()
        allowed = client.get(
            "/api/health",
            HTTP_ORIGIN="https://routecast-ahtasham.onrender.com",
        )
        self.assertEqual(
            allowed.headers.get("Access-Control-Allow-Origin"),
            "https://routecast-ahtasham.onrender.com",
        )
        denied = client.get("/api/health", HTTP_ORIGIN="https://example.invalid")
        self.assertNotEqual(
            denied.headers.get("Access-Control-Allow-Origin"),
            "https://example.invalid",
        )
        self.assertNotEqual(denied.headers.get("Access-Control-Allow-Origin"), "*")

    def test_denver_like_97_percent_overlap_retained_but_99_rejected(self):
        # Denver-SLC live A/B were distinct provider strategies at 96.5%
        # shared corridor: below the >98% duplicate threshold, so retained
        # and flagged by plan_trip's >85% warning. Near-identical >98%
        # geometry is still rejected as a duplicate.
        def route(shared, far):
            pts = [[39 + i * 0.1, -105] for i in range(shared)]
            pts += [[45 + i * 0.1, -90] for i in range(far)]
            return {"geometry": pts, "strategy": "x"}

        base = route(100, 0)
        denver_like = route(97, 3)
        duplicate = route(99, 1)
        self.assertAlmostEqual(services.route_overlap(base, denver_like), 0.97)
        self.assertEqual(len(services._dedupe([base, denver_like])), 2)
        self.assertAlmostEqual(services.route_overlap(base, duplicate), 0.99)
        self.assertEqual(len(services._dedupe([base, duplicate])), 1)
