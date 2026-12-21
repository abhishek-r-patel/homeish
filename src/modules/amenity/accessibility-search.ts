// Select bookable spaces that contain every requested accessibility feature.
export function selectAccessibleAmenityIds(
  amenities: readonly {
    id: string;
    accessibility_features: readonly string[];
  }[],
  selectedFeatures: readonly string[],
): Set<string> {
  return new Set(
    amenities
      .filter(
        (amenity) =>
          !selectedFeatures.length ||
          selectedFeatures.every((feature) =>
            amenity.accessibility_features.includes(feature),
          ),
      )
      .map((amenity) => amenity.id),
  );
}
