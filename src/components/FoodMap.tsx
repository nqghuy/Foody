import React, { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { Restaurant, Review } from '../types/foody';
import { MapPin, ArrowRight, X } from 'lucide-react';

interface FoodMapProps {
  restaurants: Restaurant[];
  reviews: Review[];
  hoveredRestaurantId: string | null;
  onHoverRestaurant: (restaurantId: string | null) => void;
  onSelectRestaurant: (restaurant: Restaurant) => void;
  selectedDistrict: string;
}

const ASPECTS = [
  { label: 'đồ_ăn', keys: ['đồ_ăn', 'food'] },
  { label: 'giá_cả', keys: ['giá_cả', 'price'] },
  { label: 'dịch_vụ', keys: ['dịch_vụ', 'service'] },
  { label: 'không_gian', keys: ['không_gian', 'space', 'ambience'] },
] as const;

const SENTIMENT_SCORES: Record<string, number> = {
  positive: 5,
  neutral: 3,
  mixed: 4,
  negative: 1,
};

function getAspectAverages(reviews: Review[]) {
  return ASPECTS.map(({ label, keys }) => {
    const scores: number[] = [];
    for (const review of reviews) {
      const byAspect = review.absaAnalysis?.byAspect;
      if (!byAspect) continue;
      const aspectResult = keys.map((key) => byAspect[key]).find(Boolean);
      if (!aspectResult || typeof aspectResult !== 'object') continue;
      const sentiment = (aspectResult as Record<string, unknown>).sentiment;
      if (typeof sentiment !== 'string') continue;
      const normalized = sentiment.toLowerCase().replace(/_/g, ' ').trim();
      const score = SENTIMENT_SCORES[normalized];
      // Do not count a not-mentioned aspect as neutral.
      if (score !== undefined) scores.push(score);
    }
    return {
      label,
      average: scores.length ? scores.reduce((sum, score) => sum + score, 0) / scores.length : null,
      reviewCount: scores.length,
    };
  });
}

function getRestaurantAspectScore(restaurantId: string, reviews: Review[], aspect: string) {
  const restaurantReviews = reviews.filter((review) => review.restaurantId === restaurantId);
  return getAspectAverages(restaurantReviews).find((item) => item.label === aspect)?.average ?? null;
}

function getMarkerColor(score: number | null) {
  if (score === null) return '#78716c';
  if (score >= 4) return '#15803d';
  if (score >= 3) return '#eab308';
  return '#dc2626';
}

function markerHtml(restaurant: Restaurant, score: number | null, selectedAspect: string, isHovered: boolean) {
  const color = getMarkerColor(score);
  const scoreTextColor = score !== null && score >= 3 && score < 4 ? '#1c1917' : '#ffffff';
  const displayName = restaurant.name.split(' (')[0];
  return `
    <div class="cursor-pointer transition-transform duration-200 ${isHovered ? 'scale-110 z-30' : ''}">
      <div style="background:${color};color:${scoreTextColor}" class="flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold shadow-md ${isHovered ? 'ring-4 ring-stone-900/20' : ''}">
        <span>${score === null ? '—' : `${score.toFixed(1)}/5`}</span>
        <span class="opacity-90 truncate max-w-[100px]">${displayName}</span>
      </div>
      <div style="background:${color}" class="w-2.5 h-2.5 rotate-45 mx-auto -mt-1.5"></div>
      <span class="sr-only">${selectedAspect}</span>
    </div>
  `;
}

export const FoodMap: React.FC<FoodMapProps> = ({
  restaurants,
  reviews,
  hoveredRestaurantId,
  onHoverRestaurant,
  onSelectRestaurant,
  selectedDistrict,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const markersRef = useRef<{ [id: string]: L.Marker }>({});

  const [activePreviewRestaurant, setActivePreviewRestaurant] = useState<Restaurant | null>(null);
  const [selectedAspect, setSelectedAspect] = useState<string>(ASPECTS[0].label);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current) return;

    if (!mapInstanceRef.current) {
      // Create Leaflet Map centered on central Hanoi
      const map = L.map(mapContainerRef.current, {
        center: [21.033, 105.850],
        zoom: 14,
        zoomControl: false,
        attributionControl: false,
      });

      // OpenStreetMap tiles with a public fallback if OSM is unreachable.
      const osmTiles = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        subdomains: ['a', 'b', 'c'],
      }).addTo(map);
      let usingFallbackTiles = false;
      osmTiles.on('tileerror', () => {
        if (usingFallbackTiles) return;
        usingFallbackTiles = true;
        console.warn('OpenStreetMap tiles failed to load; switching to fallback map tiles.');
        osmTiles.remove();
        L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
          maxZoom: 19,
          subdomains: 'abcd',
          attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
        }).addTo(map);
      });

      // Add zoom control top-right
      L.control.zoom({ position: 'topright' }).addTo(map);

      // Attribution bottom-right
      L.control.attribution({ position: 'bottomright', prefix: '© OpenStreetMap' }).addTo(map);

      mapInstanceRef.current = map;
      requestAnimationFrame(() => map.invalidateSize());
    }

    return () => {
      if (mapInstanceRef.current) {
        mapInstanceRef.current.remove();
        mapInstanceRef.current = null;
      }
    };
  }, []);

  // Sync Markers when restaurants change
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;
    map.invalidateSize();

    // Clear existing markers
    Object.values(markersRef.current).forEach((marker) => marker.remove());
    markersRef.current = {};

    const bounds = L.latLngBounds([]);

    restaurants.forEach((restaurant) => {
      const { lat, lng } = restaurant.coordinates;
      bounds.extend([lat, lng]);

      // Custom HTML Pin Marker
      const isHovered = hoveredRestaurantId === restaurant.id;
      const score = getRestaurantAspectScore(restaurant.id, reviews, selectedAspect);
      const html = markerHtml(restaurant, score, selectedAspect, isHovered);

      const customIcon = L.divIcon({
        className: 'custom-food-pin',
        html,
        iconSize: [130, 42],
        iconAnchor: [65, 42],
      });

      const marker = L.marker([lat, lng], { icon: customIcon }).addTo(map);

      // Event handlers for hover and click
      marker.on('mouseover', () => {
        onHoverRestaurant(restaurant.id);
        setActivePreviewRestaurant(restaurant);
      });

      marker.on('click', () => {
        onSelectRestaurant(restaurant);
      });

      markersRef.current[restaurant.id] = marker;
    });

    // Fit map bounds if restaurants exist
    if (restaurants.length > 0 && bounds.isValid()) {
      map.fitBounds(bounds, { padding: [40, 40], maxZoom: 15 });
    }
  }, [restaurants]);

  // Handle external hover changes (e.g. from list card hover)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (hoveredRestaurantId) {
      const target = restaurants.find((r) => r.id === hoveredRestaurantId);
      if (target) {
        setActivePreviewRestaurant(target);
        // Pan gently to hovered restaurant
        map.panTo([target.coordinates.lat, target.coordinates.lng], {
          animate: true,
          duration: 0.5,
        });
      }
    }

    // Update marker styling
    restaurants.forEach((restaurant) => {
      const marker = markersRef.current[restaurant.id];
      if (!marker) return;

      const isHovered = hoveredRestaurantId === restaurant.id;
      const score = getRestaurantAspectScore(restaurant.id, reviews, selectedAspect);
      const html = markerHtml(restaurant, score, selectedAspect, isHovered);

      marker.setIcon(
        L.divIcon({
          className: 'custom-food-pin',
          html,
          iconSize: [130, 42],
          iconAnchor: [65, 42],
        })
      );
    });
  }, [hoveredRestaurantId, restaurants, reviews, selectedAspect]);

  // Find reviews for currently active preview restaurant
  const currentRestaurantReviews = activePreviewRestaurant
    ? reviews.filter((r) => r.restaurantId === activePreviewRestaurant.id)
    : [];

  const latestReview = currentRestaurantReviews[0];
  const aspectAverages = getAspectAverages(currentRestaurantReviews);

  const handleResetView = () => {
    if (mapInstanceRef.current) {
      mapInstanceRef.current.setView([21.033, 105.850], 14, { animate: true });
    }
  };

  return (
    <div className="relative w-full h-[580px] lg:h-[650px] rounded-2xl overflow-hidden border border-stone-300 shadow-sm bg-stone-100">
      {/* The Leaflet Canvas */}
      <div ref={mapContainerRef} className="w-full h-full z-0" />

      {/* Top Banner Guide on the Map */}
      <div className="absolute top-4 left-4 z-10 bg-white/95 backdrop-blur-md px-3.5 py-2 rounded-xl border border-stone-200/90 shadow-sm flex items-center gap-2 text-xs font-medium text-stone-700 pointer-events-auto">
        <MapPin className="w-4 h-4 text-[#9A3412]" />
        <span>Di chuột vào quán trên bản đồ để xem đánh giá & review</span>
        <button
          onClick={handleResetView}
          className="ml-2 text-[11px] text-[#9A3412] hover:underline font-semibold cursor-pointer"
        >
          Trọng tâm Hà Nội
        </button>
      </div>

      <div className="absolute top-20 left-3 right-3 sm:top-4 sm:left-auto sm:right-4 sm:w-72 z-10 bg-white/95 backdrop-blur-md p-3 rounded-xl border border-stone-200/90 shadow-sm text-xs">
        <div className="font-semibold text-stone-700 mb-2">Tô màu theo khía cạnh</div>
        <div className="flex flex-wrap gap-1.5">
          {ASPECTS.map(({ label }) => (
            <button
              key={label}
              onClick={() => setSelectedAspect(label)}
              aria-pressed={selectedAspect === label}
              className={`px-2 py-1 rounded-md font-semibold transition-colors ${
                selectedAspect === label
                  ? 'bg-stone-900 text-white'
                  : 'bg-stone-100 text-stone-600 hover:bg-stone-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 mt-2 text-[10px] text-stone-600">
          <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-full bg-green-700" /> Cao ≥ 4</span>
          <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-full bg-yellow-500" /> Trung bình 3–3.9</span>
          <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-full bg-red-600" /> Thấp &lt; 3</span>
          <span className="flex items-center gap-1"><i className="w-2.5 h-2.5 rounded-full bg-stone-500" /> Chưa có dữ liệu</span>
        </div>
      </div>

      {/* Interactive Review Hover / Preview Popover Card */}
      {activePreviewRestaurant && (
        <div
          className="absolute bottom-4 left-4 right-4 sm:left-4 sm:right-auto sm:w-96 z-20 bg-white rounded-2xl border border-stone-300 shadow-2xl p-4 sm:p-5 animate-slide-up backdrop-blur-md pointer-events-auto"
          onMouseEnter={() => onHoverRestaurant(activePreviewRestaurant.id)}
          onMouseLeave={() => onHoverRestaurant(null)}
        >
          {/* Card Header */}
          <div className="flex items-start justify-between gap-3 mb-2">
            <div>
              <div className="flex items-center gap-1.5 text-[11px] text-stone-500 font-sans">
                <span className="font-semibold text-[#9A3412]">{activePreviewRestaurant.category}</span>
                <span aria-hidden="true">·</span>
                <span>{activePreviewRestaurant.district}</span>
              </div>
              <h3
                onClick={() => onSelectRestaurant(activePreviewRestaurant)}
                className="font-serif text-base sm:text-lg font-bold text-stone-900 hover:text-[#9A3412] cursor-pointer transition-colors leading-tight"
              >
                {activePreviewRestaurant.name}
              </h3>
            </div>

            <button
              onClick={() => setActivePreviewRestaurant(null)}
              className="text-stone-400 hover:text-stone-700 p-1 rounded-md transition-colors cursor-pointer"
              title="Đóng xem trước"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-x-2 gap-y-1 text-xs text-stone-600 mb-3">
            {aspectAverages.map(({ label, average, reviewCount }) => (
              <span key={label}>
                {label}:{' '}
                <strong className="text-stone-800">
                  {average === null ? '—' : `${average.toFixed(1)} / 5`}
                </strong>
                {reviewCount > 0 && <span className="ml-1 text-stone-400">({reviewCount})</span>}
              </span>
            ))}
          </div>

          {/* Review Quote Highlight */}
          {latestReview ? (
            <div className="bg-stone-50 p-2.5 rounded-xl border border-stone-200/80 mb-3 text-xs">
              <div className="flex items-center justify-between text-[11px] text-stone-500 mb-1">
                <span className="font-bold text-stone-800">{latestReview.authorName}</span>
              </div>
              <p className="text-stone-700 italic line-clamp-2 leading-relaxed">
                "{latestReview.content}"
              </p>
            </div>
          ) : (
            <p className="text-xs text-stone-500 italic mb-3">
              Chưa có bài review chi tiết. Hãy là người đầu tiên đánh giá!
            </p>
          )}

          {/* Card Footer Actions */}
          <div className="pt-2 border-t border-stone-100 flex items-center justify-between">
            <span className="text-xs font-semibold text-stone-700 tabular-nums">
              {activePreviewRestaurant.priceRange}
            </span>

            <button
              onClick={() => onSelectRestaurant(activePreviewRestaurant)}
              className="px-3 py-1.5 bg-[#9A3412] hover:bg-[#78280E] text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1 cursor-pointer shadow-2xs"
            >
              <span>Xem chi tiết & Review</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
