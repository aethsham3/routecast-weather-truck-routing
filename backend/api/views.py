from datetime import datetime
from rest_framework.decorators import api_view
from rest_framework.response import Response
from . import services


@api_view(["GET"])
def health(request):
    return Response({"status": "ok", "app": "ROUTECAST"})


@api_view(["GET"])
def geocode(request):
    q = request.GET.get("q", "").strip()
    if len(q) < 3:
        return Response({"results": []})
    try:
        return Response({"results": services.geocode(q)})
    except Exception:
        return Response(
            {"error": "Location search unavailable right now. Try again in a moment."},
            status=502,
        )


@api_view(["POST"])
def plan(request):
    d = request.data
    try:
        load = float(d["load_lb"])
        spacing = float(d["spacing_mi"])
        if not (0 <= load <= 80000):
            raise ValueError("Load must be 0-80,000 lb")
        if spacing not in (10, 25, 50):
            raise ValueError("Spacing must be 10, 25 or 50")
        dep = datetime.fromisoformat(str(d["departure"]).replace("Z", "+00:00"))
        if dep.tzinfo is None:
            raise ValueError("Departure must include timezone")
        return Response(
            services.plan_trip(d["origin"], d["destination"], dep, load, spacing)
        )
    except KeyError as e:
        return Response({"error": f"Missing {e}"}, status=400)
    except services.RoutingUnavailable as e:
        return Response({"error": str(e)[:300]}, status=502)
    except ValueError as e:
        return Response({"error": str(e)[:300]}, status=400)
    except Exception:
        return Response(
            {"error": "Planning failed right now. Please try again in a moment."},
            status=502,
        )
