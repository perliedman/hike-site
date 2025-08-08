import geopandas as gpd
import requests
from shapely.geometry import Point, Polygon
import json

# --- CONFIGURATION ---
GEOJSON_FILE = "src/data/trail.json"  # Replace with your path
BUFFER_DISTANCE_METERS = 250
AMENITY_FILTER = [
    "cafe",
    "restaurant",
    "pub",
    "fast_food",
    "biergarten",
    "drinking_water",
    "toilets",
    "shelter",
    "bench",
    "picnic_table",
    "parking",
]
TRANSPORT_FILTERS = [
    ("highway", "bus_stop"),
    ("railway", "station"),
    ("railway", "tram_stop"),
    ("railway", "halt"),
]


def poi_type(tags):
    if "amenity" in tags:
        return tags["amenity"]
    elif any([tags.get(tag) == value for tag, value in TRANSPORT_FILTERS]):
        return "public_transport"


def poi_filter(poi):
    tags = poi.get("tags", {})
    amenity = tags.get("amenity")
    if amenity == "shelter":
        return tags.get("shelter_type") in [
            "picnic_shelter",
            "weather_shelter",
            "lean_to",
            "basic_hut",
        ]
    elif amenity == "parking":
        access = tags.get("access")
        return access is None or access in ["yes", "permissive"]

    return True


def build_query_blocks(filters, miny, minx, maxy, maxx):
    query_parts = []
    for key, value in filters:
        for t in ["node", "way", "relation"]:
            part = f'{t}["{key}"="{value}"]({miny},{minx},{maxy},{maxx});'
            query_parts.append(part)
    return "\n".join(query_parts)


# --- STEP 1: Load trail and buffer it ---
trail_gdf = gpd.read_file(GEOJSON_FILE)

# Project to metric (Web Mercator), buffer, then back to WGS84
trail_buffer = (
    trail_gdf.to_crs(epsg=3006).buffer(BUFFER_DISTANCE_METERS).to_crs(epsg=4326)
)
buffer_union = gpd.GeoSeries(trail_buffer.unary_union, crs="EPSG:4326")

# Get bounding box for Overpass
minx, miny, maxx, maxy = buffer_union.total_bounds

# --- STEP 2: Query Overpass for amenities in bbox ---
# Build Overpass query
overpass_url = "https://overpass-api.de/api/interpreter"

query = f"""
[out:json][timeout:60];
(
  {build_query_blocks([('amenity', a) for a in AMENITY_FILTER], miny, minx, maxy, maxx)}
  {build_query_blocks(TRANSPORT_FILTERS, miny, minx, maxy, maxx)}
);
out body geom;
"""

response = requests.get(overpass_url, params={"data": query})
data = response.json()

# --- STEP 3: Filter results within buffer ---
features = []
for el in [el for el in data["elements"] if poi_filter(el)]:
    geometry_type = el["type"]
    tags = el.get("tags", {})
    tags["type"] = poi_type(tags)

    if geometry_type == "node":
        pt = Point(el["lon"], el["lat"])

    elif geometry_type in ["way", "relation"] and "geometry" in el:
        coords = [(pt["lon"], pt["lat"]) for pt in el["geometry"]]

        # Try to make a polygon (must be closed for Polygon)
        try:
            if coords[0] != coords[-1]:
                coords.append(coords[0])  # Ensure closed
            polygon = Polygon(coords)
            pt = polygon.centroid
        except Exception as e:
            continue  # Skip invalid geometries

    else:
        continue  # Skip if we don't know how to handle

    # Check if point is within buffer
    if buffer_union.iloc[0].contains(pt):
        features.append(
            {
                "type": "Feature",
                "geometry": {
                    "type": "Point",
                    "coordinates": [pt.x, pt.y],
                },
                "properties": tags,
            }
        )

# --- STEP 4: Save or print ---
output_geojson = {
    "type": "FeatureCollection",
    "features": features,
}

with open("src/data/pois.json", "w") as f:
    json.dump(output_geojson, f, indent=2)

print(f"Found {len(features)} nearby POIs within {BUFFER_DISTANCE_METERS}m of trail.")
