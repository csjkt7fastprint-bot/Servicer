/// <reference types="google.maps" />
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { MapPin, Navigation, Route as RouteIcon } from 'lucide-react';

export interface CustomerMapPin {
  id: number;
  customerCode: string;
  name: string;
  phone: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  activeServices: number;
}

const WORKSHOP_ORIGIN: google.maps.LatLngLiteral = {
  lat: -6.175392,
  lng: 106.827153,
};

type ComputeRoutesPromise = ReturnType<typeof google.maps.routes.Route.computeRoutes>;

function RouteRenderer({
  origin,
  destination,
  onRouteMeta,
}: {
  origin: google.maps.LatLngLiteral;
  destination: google.maps.LatLngLiteral;
  onRouteMeta: (meta: { distanceText: string; durationText: string } | null) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');
  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const onRouteMetaRef = useRef(onRouteMeta);
  onRouteMetaRef.current = onRouteMeta;

  const originLat = origin.lat;
  const originLng = origin.lng;
  const destLat = destination.lat;
  const destLng = destination.lng;

  useEffect(() => {
    if (!routesLib || !map) {
      polylinesRef.current.forEach((p) => p.setMap(null));
      return;
    }

    const requestKey = `${originLat},${originLng}->${destLat},${destLng}:DRIVING`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      activePromise = routesLib.Route.computeRoutes({
        origin: { lat: originLat, lng: originLng },
        destination: { lat: destLat, lng: destLng },
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      });
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then(({ routes }) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        if (!routes || routes.length === 0) {
          onRouteMetaRef.current(null);
          return;
        }
        const route = routes[0];
        const newPolylines = route.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#1d4ed8',
            strokeOpacity: 0.95,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;
        if (route.viewport) {
          map.fitBounds(route.viewport);
        }

        const km = ((route.distanceMeters || 0) / 1000).toFixed(1);
        const mins = Math.max(1, Math.round((route.durationMillis || 0) / 60000));
        onRouteMetaRef.current({
          distanceText: `${km} km`,
          durationText: `${mins} menit`,
        });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) inFlightRef.current = null;
        lastFetchedKeyRef.current = requestKey;
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes('RESOURCE_EXHAUSTED') || msg.includes('429')) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Route computation failed:', err);
        onRouteMetaRef.current(null);
      });

    return () => {
      cancelled = true;
    };
  }, [routesLib, map, originLat, originLng, destLat, destLng]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

function CustomerPinMarker({
  pin,
  isSelected,
  onSelect,
  onRoute,
}: {
  pin: CustomerMapPin;
  isSelected: boolean;
  onSelect: () => void;
  onRoute: () => void;
}) {
  const [markerRef, setMarker] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const refCallback = useCallback(
    (m: google.maps.marker.AdvancedMarkerElement | null) => setMarker(m),
    [],
  );

  if (pin.lat === null || pin.lng === null) return null;

  return (
    <>
      <AdvancedMarker
        ref={refCallback}
        position={{ lat: pin.lat, lng: pin.lng }}
        onClick={onSelect}
        title={pin.name}
      >
        <Pin
          background={pin.activeServices > 0 ? '#1d4ed8' : '#0f172a'}
          borderColor="#ffffff"
          glyphColor="#ffffff"
        />
      </AdvancedMarker>
      {isSelected && markerRef && (
        <InfoWindow anchor={markerRef} onCloseClick={onSelect} maxWidth={260}>
          <div className="p-1 text-slate-900">
            <p className="font-semibold text-sm">{pin.name}</p>
            <p className="text-xs text-slate-500 mt-0.5">
              {pin.customerCode} · {pin.phone}
            </p>
            {pin.address && (
              <p className="text-xs text-slate-600 mt-1.5 leading-snug">
                {pin.address}
              </p>
            )}
            <div className="mt-2.5 flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs font-medium text-blue-700 tabular-nums">
                {pin.activeServices} unit aktif
              </span>
              <button
                type="button"
                onClick={onRoute}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-900 text-white text-xs font-medium hover:bg-slate-800"
              >
                <Navigation className="w-3 h-3" />
                <span>Rute</span>
              </button>
            </div>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

export function CustomerMapPanel({ pins }: { pins: CustomerMapPin[] }) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [selectedPinId, setSelectedPinId] = useState<number | null>(null);
  const [routeTarget, setRouteTarget] = useState<CustomerMapPin | null>(null);
  const [routeMeta, setRouteMeta] = useState<{
    distanceText: string;
    durationText: string;
  } | null>(null);

  const validPins = pins.filter((p) => p.lat !== null && p.lng !== null);
  const defaultCenter =
    validPins.length > 0
      ? { lat: validPins[0].lat as number, lng: validPins[0].lng as number }
      : WORKSHOP_ORIGIN;

  if (!apiKey) {
    return (
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5">
        <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm mb-1">
          <MapPin className="w-4 h-4 text-blue-700 dark:text-blue-400" />
          <span>Peta Lokasi Customer &amp; Kunjungan Teknisi</span>
        </div>
        <p className="text-sm text-slate-500 dark:text-slate-400">
          Kunci API Google Maps belum dikonfigurasi pada environment aplikasi.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Peta Lokasi Customer &amp; Rute Kunjungan Teknisi
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {validPins.length} lokasi customer terpetakan · Klik pin untuk rute perjalanan dari workshop
          </p>
        </div>
        {routeTarget && (
          <div className="flex items-center gap-2 text-xs bg-blue-50 dark:bg-blue-950/60 text-blue-800 dark:text-blue-200 border border-blue-200 dark:border-blue-800 px-3 py-1.5 rounded-lg">
            <RouteIcon className="w-3.5 h-3.5 shrink-0" />
            <span>
              Ke {routeTarget.name}
              {routeMeta ? `: ${routeMeta.distanceText} (${routeMeta.durationText})` : ''}
            </span>
            <button
              type="button"
              onClick={() => {
                setRouteTarget(null);
                setRouteMeta(null);
              }}
              className="ml-1 font-semibold underline hover:text-blue-950 dark:hover:text-white"
            >
              Reset
            </button>
          </div>
        )}
      </div>

      <div className="w-full h-[360px] bg-slate-100 dark:bg-slate-800 relative">
        <APIProvider apiKey={apiKey} libraries={['marker', 'routes']} language="id" region="ID">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            defaultCenter={defaultCenter}
            defaultZoom={11}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            style={{ width: '100%', height: '100%' }}
          >
            {/* Workshop Origin Marker */}
            <AdvancedMarker position={WORKSHOP_ORIGIN} title="Pusat Workshop Service">
              <Pin background="#0f172a" borderColor="#ffffff" glyphColor="#60a5fa" />
            </AdvancedMarker>

            {validPins.map((pin) => (
              <CustomerPinMarker
                key={pin.id}
                pin={pin}
                isSelected={selectedPinId === pin.id}
                onSelect={() =>
                  setSelectedPinId((prev) => (prev === pin.id ? null : pin.id))
                }
                onRoute={() => {
                  setRouteTarget(pin);
                  setSelectedPinId(null);
                }}
              />
            ))}

            {routeTarget && routeTarget.lat !== null && routeTarget.lng !== null && (
              <RouteRenderer
                origin={WORKSHOP_ORIGIN}
                destination={{ lat: routeTarget.lat, lng: routeTarget.lng }}
                onRouteMeta={setRouteMeta}
              />
            )}
          </GoogleMap>
        </APIProvider>
      </div>
    </div>
  );
}
