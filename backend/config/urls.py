from django.urls import path
from api.views import health, geocode, plan

urlpatterns = [
    path("api/health", health),
    path("api/geocode", geocode),
    path("api/plan", plan),
]
