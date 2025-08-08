import Text from "ol/style/Text";
import CircleStyle from "ol/style/Circle";
import Cluster from "ol/source/Cluster";
import GeoJSON from "ol/format/GeoJSON";
import { useEffect, useMemo, useRef } from "react";
import { Feature, Map } from "ol";
import VectorSource from "ol/source/Vector";
import VectorLayer from "ol/layer/Vector";
import Style from "ol/style/Style";
import Stroke from "ol/style/Stroke";
import Fill from "ol/style/Fill";
import { Pixel } from "ol/pixel";
import { FeatureCollection, Point } from "geojson";

const poiGroups = ["food", "basics", "transport"] as const;
export type PoiGroup = (typeof poiGroups)[number];

export function usePois(
  map: Map | null,
  pois: FeatureCollection<Point>,
  visibleGroups: Record<PoiGroup, boolean>
): {
  getPoisAtPixel: (pixel: Pixel) => Feature[];
  setSelectedPoi: (poi: Feature | null) => void;
} {
  const features = useMemo(
    () =>
      new GeoJSON().readFeatures(pois, {
        dataProjection: "EPSG:4326",
        featureProjection: "EPSG:3006",
      }),
    [pois]
  );
  const source = useMemo(() => new VectorSource(), []);
  useEffect(() => {
    const filteredFeatures = features.filter(
      (f) => visibleGroups[poiGroup[(f.get("type") as string | null) || ""]]
    );
    source.clear();
    source.addFeatures(filteredFeatures);
  }, [features, source, visibleGroups]);
  const selectedPoi = useRef<Feature | null>();
  const layer = useMemo(() => {
    const cluster = new Cluster({ source });

    return new VectorLayer({
      source: cluster,
      style: function (feature) {
        const features = feature.get("features") as Feature[];
        const size = features.length;
        if (!size || size === 1) {
          const type = (features[0].get("type") as string | null) || "generic";
          const style =
            selectedPoi.current === feature ? selectedPoiStyle : poiStyle;
          style.getText()?.setText(icon[type] || icon["generic"]);
          return style;
        }
        const style =
          selectedPoi.current === feature ? selectedClusterStyle : clusterStyle;
        style.getText()?.setText(size.toString());
        return style;
      },
      zIndex: 7,
    });
  }, [source]);
  useEffect(() => {
    if (map) {
      map.addLayer(layer);
      return () => {
        map.removeLayer(layer);
      };
    }
  });

  return useMemo(
    () => ({
      getPoisAtPixel: (pixel) =>
        (map?.getFeaturesAtPixel(pixel, {
          layerFilter: (mapLayer) => mapLayer === layer,
        }) as Feature[]) || [],
      setSelectedPoi: (poi) => {
        selectedPoi.current = poi;
        layer.changed();
      },
    }),
    [layer, map]
  );
}

export function Poi({ poi }: { poi: Feature }) {
  const features = (poi.get("features") as Feature[]) || [];

  return (
    <div className="flex flex-col items-start">
      {features.slice(0, features.length > 6 ? 5 : 6).map((poi) => {
        let title: string;
        const name = poi.get("name") as string | null;
        const type = poi.get("type") as string;
        if (name) {
          title = `${name} (${typeName[type]})`;
        } else {
          title = typeName[type];
        }
        return (
          <div className="font-bold text-lg">
            <i className="fas mr-3">{icon[type]}</i>
            {title}
          </div>
        );
      })}
      {features.length > 6 ? (
        <div className="font-bold text-lg">
          ...och {features.length - 5} fler saker
        </div>
      ) : null}
    </div>
  );
}

export function PoiGroupSelector({
  visibleGroups,
  setVisibleGroups,
}: {
  visibleGroups: Record<PoiGroup, boolean>;
  setVisibleGroups: (g: Record<PoiGroup, boolean>) => void;
}) {
  return (
    <div className="text-sm flex flex-col gap-2">
      {poiGroups.map((g) => {
        const id = `poi-group-${g}`;
        return (
          <div key={g}>
            <input
              type="checkbox"
              checked={visibleGroups[g]}
              onChange={(e) =>
                setVisibleGroups({ ...visibleGroups, [g]: e.target.checked })
              }
              id={id}
            />{" "}
            <label htmlFor={id}>{groupName[g]}</label>
          </div>
        );
      })}
    </div>
  );
}

const poiStyle = new Style({
  image: new CircleStyle({
    radius: 10,
    stroke: new Stroke({ color: "red", width: 1 }),
    fill: new Fill({ color: "yellow" }),
  }),
  text: new Text({
    fill: new Fill({
      color: "#000",
    }),
    font: "normal 12px FontAwesome",
  }),
});
const selectedPoiStyle = new Style({
  image: new CircleStyle({
    radius: 12,
    stroke: new Stroke({ color: "red", width: 2 }),
    fill: new Fill({ color: "yellow" }),
  }),
  text: new Text({
    fill: new Fill({
      color: "#000",
    }),
    font: "normal 11px FontAwesome",
  }),
});
const clusterStyle = new Style({
  image: new CircleStyle({
    radius: 10,
    stroke: new Stroke({
      color: "#fff",
    }),
    fill: new Fill({
      color: [0x33, 0x99, 0xcc, 192],
    }),
  }),
  text: new Text({
    offsetX: 1,
    font: "normal 11px SansSerif",
    fill: new Fill({
      color: "#fff",
    }),
  }),
});
const selectedClusterStyle = new Style({
  image: new CircleStyle({
    radius: 12,
    stroke: new Stroke({
      color: "#fff",
      width: 2,
    }),
    fill: new Fill({
      color: [0x33, 0x99, 0xcc, 192],
    }),
  }),
  text: new Text({
    offsetX: 1,
    font: "bold 12px SansSerif",
    fill: new Fill({
      color: "#fff",
    }),
  }),
});

const icon: Record<string, string> = {
  cafe: "\uf0f4",
  restaurant: "\uf2e7",
  pub: "\ue0b3",
  fast_food: "\uf805",
  biergarten: "\ue0b3",
  drinking_water: "\ue006",
  bench: "\uf4b8",
  picnic_table: "\ue32d",
  parking: "\uf540",
  public_transport: "\uf55e",
  toilets: "\uf7bd",
  shelter: "\ue537",
  generic: "\uf6ec",
};

const typeName: Record<string, string> = {
  cafe: "Café",
  restaurant: "Restaurang",
  pub: "Pub",
  fast_food: "Snabbmat",
  biergarten: "Pub",
  drinking_water: "Dricksvatten",
  bench: "Bänk",
  picnic_table: "Bord",
  parking: "Parkering",
  public_transport: "Kollektivtrafik",
  toilets: "Toalett",
  shelter: "Vindskydd",
  generic: "",
};

const poiGroup: Record<string, PoiGroup> = {
  cafe: "food",
  restaurant: "food",
  pub: "food",
  fast_food: "food",
  biergarten: "food",
  drinking_water: "basics",
  bench: "basics",
  picnic_table: "basics",
  parking: "transport",
  public_transport: "transport",
  toilets: "basics",
  shelter: "basics",
  generic: "basics",
};

const groupName: Record<PoiGroup, string> = {
  basics: "Vandring",
  food: "Mat & Dryck",
  transport: "Transport",
};
