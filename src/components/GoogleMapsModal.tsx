import { useCallback, useEffect, useRef, useState } from 'react';
import {
  APILoadingStatus,
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  InfoWindow,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Compass,
  Crosshair,
  ExternalLink,
  Hand,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  Navigation,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Search,
  Star,
  Video,
  VideoOff,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { HAND_CONNECTIONS } from '../services/HandGestureEngine';
import type {
  CameraFacingMode,
  CameraStatus,
  DualControlSnapshot,
  GoogleMapControlCommand,
  GoogleMapTelemetrySnapshot,
  GoogleMapViewType,
  HandLandmarkPoint,
  HandPoseData,
} from '../types/assistant';

const MAPS_API_KEY =
  (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() ?? '';
const MAPS_MAP_ID =
  (import.meta.env.VITE_GOOGLE_MAPS_MAP_ID as string | undefined)?.trim() ||
  'DEMO_MAP_ID';

const DEFAULT_CENTER = { lat: 22.5726, lng: 88.3639 };
const DEFAULT_ZOOM = 12;

interface PlaceMarkerItem {
  id: string;
  name: string;
  address: string;
  category: string;
  location: google.maps.LatLngLiteral;
  rating?: number | null;
  userRatingCount?: number | null;
  googleMapsUri?: string | null;
}

const NEARBY_CATEGORIES: ReadonlyArray<{
  label: string;
  primaryType: string;
}> = [
  { label: 'Restaurants', primaryType: 'restaurant' },
  { label: 'Cafes', primaryType: 'cafe' },
  { label: 'Hospitals', primaryType: 'hospital' },
  { label: 'Parks', primaryType: 'park' },
  { label: 'Transit', primaryType: 'transit_station' },
];

const MAP_GESTURE_GUIDE: ReadonlyArray<{
  gesture: string;
  pose: string;
  action: string;
}> = [
  {
    gesture: 'Two Fingers',
    pose: 'Index + Middle Extended',
    action: 'Move hand left/right to rotate map 0°–360°',
  },
  {
    gesture: 'Three Fingers',
    pose: '3 Fingers Extended (1x Latch)',
    action: 'Switch Roadmap / Satellite view',
  },
  {
    gesture: 'Five Fingers',
    pose: 'All 5 Fingers Spread',
    action: 'Smooth Zoom In',
  },
  {
    gesture: 'Closed Fist',
    pose: 'All Fingers Folded',
    action: 'Smooth Zoom Out',
  },
  {
    gesture: 'Open Palm',
    pose: 'Flat Open Palm',
    action: 'Activate / Pause Map Gesture Control',
  },
];

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /429|RESOURCE_EXHAUSTED|OVER_QUERY_LIMIT|quota/i.test(msg);
}

function normalizeHeadingDeg(deg: number): number {
  const mod = ((deg % 360) + 360) % 360;
  return Math.round(mod);
}

function mapCategoryToPrimaryType(raw?: string): string {
  const lower = (raw || '').toLowerCase();
  if (/cafe|coffee|tea/.test(lower)) return 'cafe';
  if (/hospital|clinic|doctor|medical|pharmacy/.test(lower)) return 'hospital';
  if (/park|garden/.test(lower)) return 'park';
  if (/station|metro|train|bus|transit|airport/.test(lower)) return 'transit_station';
  if (/hotel|stay|lodging/.test(lower)) return 'lodging';
  if (/mall|shop|store|market/.test(lower)) return 'shopping_mall';
  if (/atm|bank/.test(lower)) return 'bank';
  return 'restaurant';
}

interface PlaceMarkerWithRefProps {
  place: PlaceMarkerItem;
  isSelected: boolean;
  onSelect: (
    place: PlaceMarkerItem,
    marker: google.maps.marker.AdvancedMarkerElement
  ) => void;
}

function PlaceMarkerWithRef({
  place,
  isSelected,
  onSelect,
}: PlaceMarkerWithRefProps) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  return (
    <AdvancedMarker
      ref={markerRef}
      position={place.location}
      title={place.name}
      zIndex={isSelected ? 30 : 10}
      onClick={() => {
        if (marker) {
          onSelect(place, marker);
        }
      }}
    >
      <Pin
        background={isSelected ? '#22d3ee' : '#0ea5e9'}
        borderColor={isSelected ? '#ecfeff' : '#082f49'}
        glyphColor={isSelected ? '#082f49' : '#f8fafc'}
        scale={isSelected ? 1.18 : 1}
      />
    </AdvancedMarker>
  );
}

interface GoogleMapsModalProps {
  open: boolean;
  mapsCommand: GoogleMapControlCommand | null;
  mapsTelemetry: GoogleMapTelemetrySnapshot;
  dualControl: DualControlSnapshot;
  cameraStatus: CameraStatus;
  cameraFacingMode: CameraFacingMode;
  cameraStream: MediaStream | null;
  subscribeHandLandmarks: (
    cb: (landmarks: HandLandmarkPoint[] | null) => void
  ) => () => void;
  subscribeHandPose: (cb: (pose: HandPoseData) => void) => () => void;
  onToggleCamera: () => void;
  onToggleGestureControl: () => void;
  onToggleVoiceControl: () => void;
  onToggleGesturePause: (active: boolean) => void;
  onTelemetryChange: (partial: Partial<GoogleMapTelemetrySnapshot>) => void;
  onClose: () => void;
}

interface InnerDashboardProps extends Omit<GoogleMapsModalProps, 'open'> {
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
}

function MapsDashboardInner({
  mapsCommand,
  mapsTelemetry,
  dualControl,
  cameraStatus,
  cameraFacingMode,
  cameraStream,
  subscribeHandLandmarks,
  subscribeHandPose,
  onToggleCamera,
  onToggleGestureControl,
  onToggleVoiceControl,
  onToggleGesturePause,
  onTelemetryChange,
  onClose,
  isFullscreen,
  onToggleFullscreen,
}: InnerDashboardProps) {
  const map = useMap();
  const apiStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const geometryLib = useMapsLibrary('geometry');

  const [zoom, setZoom] = useState<number>(DEFAULT_ZOOM);
  const [heading, setHeading] = useState<number>(0);
  const [mapType, setMapType] = useState<GoogleMapViewType>(
    mapsTelemetry.mapType || 'roadmap'
  );
  const [locationLabel, setLocationLabel] = useState<string>(
    mapsTelemetry.activeLocationLabel || 'Kolkata, India'
  );
  const [searchInput, setSearchInput] = useState('');
  const [searchBusy, setSearchBusy] = useState(false);
  const [nearbyBusy, setNearbyBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [places, setPlaces] = useState<PlaceMarkerItem[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<PlaceMarkerItem | null>(
    null
  );
  const [selectedAnchor, setSelectedAnchor] =
    useState<google.maps.marker.AdvancedMarkerElement | null>(null);
  const [currentUserLoc, setCurrentUserLoc] =
    useState<google.maps.LatLngLiteral | null>(null);
  const [showCameraPreview, setShowCameraPreview] = useState(true);

  const zoomRef = useRef(zoom);
  const headingRef = useRef(heading);
  const mapTypeRef = useRef(mapType);
  const gestureActiveRef = useRef(mapsTelemetry.gestureControlActive);
  const gestureEnabledRef = useRef(dualControl.gestureControlEnabled);
  const lastCommandIdRef = useRef<number>(0);
  const lastTelemetrySyncAtRef = useRef<number>(0);
  const prevSmoothXRef = useRef<number | null>(null);
  const smoothXRef = useRef<number | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const landmarkCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    zoomRef.current = zoom;
  }, [zoom]);

  useEffect(() => {
    headingRef.current = heading;
  }, [heading]);

  useEffect(() => {
    mapTypeRef.current = mapType;
  }, [mapType]);

  useEffect(() => {
    gestureActiveRef.current = mapsTelemetry.gestureControlActive;
  }, [mapsTelemetry.gestureControlActive]);

  useEffect(() => {
    gestureEnabledRef.current = dualControl.gestureControlEnabled;
  }, [dualControl.gestureControlEnabled]);

  useEffect(() => {
    if (
      apiStatus === APILoadingStatus.AUTH_FAILURE ||
      apiStatus === APILoadingStatus.FAILED
    ) {
      setMapError(
        'Google Maps failed to initialize. Verify VITE_GOOGLE_MAPS_API_KEY and billing/quota status.'
      );
    }
  }, [apiStatus]);

  // Attach local webcam stream to optional preview inside Maps Dashboard
  useEffect(() => {
    const videoEl = cameraVideoRef.current;
    if (!videoEl) return;
    const stream =
      showCameraPreview && cameraStatus === 'active' ? cameraStream : null;
    if (videoEl.srcObject !== stream) {
      videoEl.srcObject = stream;
    }
    if (stream) {
      void videoEl.play().catch(() => {});
    }
  }, [showCameraPreview, cameraStatus, cameraStream]);

  // Draw MediaPipe 21 hand landmarks locally on preview canvas
  useEffect(() => {
    if (
      !showCameraPreview ||
      cameraStatus !== 'active' ||
      !dualControl.gestureControlEnabled
    ) {
      const c = landmarkCanvasRef.current;
      if (c) {
        c.getContext('2d')?.clearRect(0, 0, c.width, c.height);
      }
      return;
    }
    const mirrored = cameraFacingMode === 'user';
    return subscribeHandLandmarks((landmarks) => {
      const canvas = landmarkCanvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);
      if (!landmarks || landmarks.length < 21) return;

      const mapX = (x: number) => (mirrored ? (1 - x) * w : x * w);
      const mapY = (y: number) => y * h;
      ctx.lineWidth = 1.8;
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.92)';
      ctx.beginPath();
      for (const [aIdx, bIdx] of HAND_CONNECTIONS) {
        const a = landmarks[aIdx];
        const b = landmarks[bIdx];
        if (!a || !b) continue;
        ctx.moveTo(mapX(a.x), mapY(a.y));
        ctx.lineTo(mapX(b.x), mapY(b.y));
      }
      ctx.stroke();

      for (let i = 0; i < landmarks.length; i++) {
        const pt = landmarks[i];
        ctx.beginPath();
        ctx.arc(mapX(pt.x), mapY(pt.y), 2.5, 0, Math.PI * 2);
        ctx.fillStyle = i === 8 || i === 12 ? '#f472b6' : '#34d399';
        ctx.fill();
      }
    });
  }, [
    showCameraPreview,
    cameraStatus,
    cameraFacingMode,
    dualControl.gestureControlEnabled,
    subscribeHandLandmarks,
  ]);

  const applyZoomStep = useCallback(
    (delta: number) => {
      if (!map) return;
      const current = map.getZoom() ?? zoomRef.current;
      const next = Math.max(2, Math.min(20, Math.round(current + delta)));
      map.setZoom(next);
      zoomRef.current = next;
      setZoom(next);
      onTelemetryChange({ zoom: next });
    },
    [map, onTelemetryChange]
  );

  const applyHeading = useCallback(
    (nextHeadingRaw: number, syncTelemetryNow = true) => {
      if (!map) return;
      const nextHeading = normalizeHeadingDeg(nextHeadingRaw);
      const tilt = nextHeading !== 0 ? 35 : 0;
      map.moveCamera({ heading: nextHeading, tilt });
      headingRef.current = nextHeading;
      setHeading(nextHeading);
      const now = Date.now();
      if (syncTelemetryNow || now - lastTelemetrySyncAtRef.current >= 140) {
        lastTelemetrySyncAtRef.current = now;
        onTelemetryChange({ heading: nextHeading });
      }
    },
    [map, onTelemetryChange]
  );

  const applyViewMode = useCallback(
    (nextType: GoogleMapViewType) => {
      setMapType(nextType);
      mapTypeRef.current = nextType;
      if (map) {
        map.setMapTypeId(nextType);
      }
      onTelemetryChange({ mapType: nextType });
    },
    [map, onTelemetryChange]
  );

  const handleResetMap = useCallback(() => {
    setMapError(null);
    setSelectedPlace(null);
    setSelectedAnchor(null);
    setLocationLabel('Kolkata, India');
    if (map) {
      map.moveCamera({
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        heading: 0,
        tilt: 0,
      });
      map.setMapTypeId('roadmap');
    }
    setMapType('roadmap');
    mapTypeRef.current = 'roadmap';
    setZoom(DEFAULT_ZOOM);
    zoomRef.current = DEFAULT_ZOOM;
    setHeading(0);
    headingRef.current = 0;
    onTelemetryChange({
      zoom: DEFAULT_ZOOM,
      heading: 0,
      mapType: 'roadmap',
      activeLocationLabel: 'Kolkata, India',
      rotationModeActive: false,
    });
  }, [map, onTelemetryChange]);

  const handleCurrentLocation = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setMapError('Browser geolocation is unavailable in this environment.');
      return;
    }
    setGeoBusy(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGeoBusy(false);
        const coords = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        setCurrentUserLoc(coords);
        setLocationLabel('Your Current Location');
        if (map) {
          map.panTo(coords);
          map.setZoom(15);
        }
        setZoom(15);
        zoomRef.current = 15;
        onTelemetryChange({
          zoom: 15,
          activeLocationLabel: 'Your Current Location',
        });
      },
      (err) => {
        setGeoBusy(false);
        if (err.code === 1) {
          setMapError(
            'Location permission denied. Allow location access in your browser to center on your GPS position.'
          );
        } else if (err.code === 3) {
          setMapError('Location request timed out. Please try again.');
        } else {
          setMapError('Unable to determine your current location.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 }
    );
  }, [map, onTelemetryChange]);

  const runPlaceTextSearch = useCallback(
    async (rawQuery: string) => {
      const cleanQuery = rawQuery.trim();
      if (!cleanQuery) return;
      if (!placesLib) {
        setMapError('Google Places library is still loading. Try again in a second.');
        return;
      }
      setSearchBusy(true);
      setMapError(null);
      setSelectedPlace(null);
      setSelectedAnchor(null);
      try {
        const { places: results } = await placesLib.Place.searchByText({
          textQuery: cleanQuery,
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'viewport',
            'rating',
            'userRatingCount',
            'googleMapsURI',
            'primaryTypeDisplayName',
          ],
          maxResultCount: 8,
          language: 'en',
        });

        const mapped: PlaceMarkerItem[] = (results ?? [])
          .filter((p) => Boolean(p.location))
          .map((p, idx) => ({
            id: p.id || `place-${idx}-${Date.now()}`,
            name: p.displayName || cleanQuery,
            address: p.formattedAddress || 'Address unavailable',
            category: p.primaryTypeDisplayName || 'Place',
            location: p.location!.toJSON(),
            rating: p.rating ?? null,
            userRatingCount: p.userRatingCount ?? null,
            googleMapsUri: p.googleMapsURI ?? null,
          }));

        setPlaces(mapped);
        const primary = mapped[0];
        if (!primary) {
          setMapError(`No locations found for "${cleanQuery}".`);
          return;
        }
        setLocationLabel(primary.name);
        if (map) {
          map.panTo(primary.location);
          const targetZoom = mapped.length === 1 ? 13 : 12;
          map.setZoom(targetZoom);
          zoomRef.current = targetZoom;
          setZoom(targetZoom);
          onTelemetryChange({
            zoom: targetZoom,
            activeLocationLabel: primary.name,
          });
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setMapError('Google Maps search quota exceeded. Please try again later.');
        } else {
          setMapError(
            err instanceof Error
              ? err.message
              : 'Place search failed. Please try another location.'
          );
        }
      } finally {
        setSearchBusy(false);
      }
    },
    [map, onTelemetryChange, placesLib]
  );

  const runNearbySearch = useCallback(
    async (rawCategory?: string) => {
      if (!placesLib || !map) {
        setMapError('Map or Places library is still initializing.');
        return;
      }
      const primaryType = mapCategoryToPrimaryType(rawCategory);
      setNearbyBusy(true);
      setMapError(null);
      setSelectedPlace(null);
      setSelectedAnchor(null);
      try {
        const centerObj = map.getCenter();
        const center: google.maps.LatLngLiteral = centerObj
          ? centerObj.toJSON()
          : currentUserLoc || DEFAULT_CENTER;
        const bounds = map.getBounds();
        let radius = 4500;
        if (bounds && geometryLib) {
          const ne = bounds.getNorthEast();
          const sw = bounds.getSouthWest();
          const diameter = geometryLib.spherical.computeDistanceBetween(ne, sw);
          radius = Math.min(Math.max(800, diameter / 2), 45000);
        }

        const { places: results } = await placesLib.Place.searchNearby({
          fields: [
            'id',
            'displayName',
            'formattedAddress',
            'location',
            'rating',
            'userRatingCount',
            'googleMapsURI',
            'primaryTypeDisplayName',
          ],
          locationRestriction: { center, radius },
          includedPrimaryTypes: [primaryType],
          maxResultCount: 8,
          rankPreference: placesLib.SearchNearbyRankPreference.POPULARITY,
        });

        const mapped: PlaceMarkerItem[] = (results ?? [])
          .filter((p) => Boolean(p.location))
          .map((p, idx) => ({
            id: p.id || `nearby-${idx}-${Date.now()}`,
            name: p.displayName || 'Nearby Place',
            address: p.formattedAddress || 'Address unavailable',
            category: p.primaryTypeDisplayName || primaryType.replace(/_/g, ' '),
            location: p.location!.toJSON(),
            rating: p.rating ?? null,
            userRatingCount: p.userRatingCount ?? null,
            googleMapsUri: p.googleMapsURI ?? null,
          }));

        setPlaces(mapped);
        if (mapped.length === 0) {
          setMapError(`No nearby ${primaryType.replace(/_/g, ' ')} found in this area.`);
        } else {
          setLocationLabel(`Nearby ${primaryType.replace(/_/g, ' ')} (${mapped.length})`);
          onTelemetryChange({
            activeLocationLabel: `Nearby ${primaryType.replace(/_/g, ' ')}`,
          });
        }
      } catch (err) {
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          setMapError('Google Maps nearby search quota exceeded.');
        } else {
          setMapError(
            err instanceof Error
              ? err.message
              : 'Nearby search failed for the current map region.'
          );
        }
      } finally {
        setNearbyBusy(false);
      }
    },
    [currentUserLoc, geometryLib, map, onTelemetryChange, placesLib]
  );

  // Execute voice / tool / gesture-dispatched map commands once map (& placesLib if needed) are ready
  useEffect(() => {
    if (!mapsCommand || mapsCommand.id === lastCommandIdRef.current) return;
    if (!map) return;
    if (
      (mapsCommand.type === 'find_place' ||
        mapsCommand.type === 'find_nearby') &&
      !placesLib
    ) {
      return;
    }
    lastCommandIdRef.current = mapsCommand.id;

    switch (mapsCommand.type) {
      case 'current_location':
        handleCurrentLocation();
        break;
      case 'zoom_in':
        applyZoomStep(1);
        break;
      case 'zoom_out':
        applyZoomStep(-1);
        break;
      case 'rotate':
        applyHeading(headingRef.current + (mapsCommand.deltaHeading ?? 45));
        break;
      case 'set_view':
        applyViewMode(
          mapsCommand.mapType ??
            (mapTypeRef.current === 'satellite' ? 'roadmap' : 'satellite')
        );
        break;
      case 'find_place':
        if (mapsCommand.query) {
          setSearchInput(mapsCommand.query);
          void runPlaceTextSearch(mapsCommand.query);
        }
        break;
      case 'find_nearby':
        void runNearbySearch(mapsCommand.query);
        break;
      case 'reset':
        handleResetMap();
        break;
      case 'open':
      default:
        break;
    }
  }, [
    map,
    placesLib,
    mapsCommand,
    handleCurrentLocation,
    applyZoomStep,
    applyHeading,
    applyViewMode,
    runPlaceTextSearch,
    runNearbySearch,
    handleResetMap,
  ]);

  // GESTURE A: Two Fingers horizontal hand movement smoothly rotates Google Map 0-360°
  useEffect(() => {
    return subscribeHandPose((pose) => {
      if (
        !gestureEnabledRef.current ||
        !gestureActiveRef.current ||
        !pose.detected ||
        pose.gesture !== 'two_fingers' ||
        !map
      ) {
        prevSmoothXRef.current = null;
        smoothXRef.current = null;
        return;
      }

      const prevSmooth = smoothXRef.current;
      const nextSmooth =
        prevSmooth === null
          ? pose.mirroredX
          : prevSmooth * 0.62 + pose.mirroredX * 0.38;
      smoothXRef.current = nextSmooth;

      if (prevSmoothXRef.current === null) {
        prevSmoothXRef.current = nextSmooth;
        return;
      }

      const dx = nextSmooth - prevSmoothXRef.current;
      prevSmoothXRef.current = nextSmooth;

      // Deadzone filter prevents micro hand tremor jitter
      if (Math.abs(dx) < 0.0022) return;

      // Smooth proportional rotation with per-frame step clamp (no sudden jumps)
      const stepDeg = Math.max(-10, Math.min(10, dx * 420));
      applyHeading(headingRef.current + stepDeg, false);
    });
  }, [map, subscribeHandPose, applyHeading]);

  const mapGestureBadge = !dualControl.gestureControlEnabled
    ? 'Off'
    : mapsTelemetry.gestureControlActive
      ? mapsTelemetry.rotationModeActive
        ? 'Rotating'
        : 'Active'
      : 'Paused';

  return (
    <div
      className={`relative flex w-full flex-col overflow-hidden bg-[#070b15] text-slate-100 shadow-2xl ${
        isFullscreen
          ? 'h-full rounded-none border-0'
          : 'h-[92dvh] max-w-[1240px] rounded-2xl border border-white/15'
      }`}
    >
      {/* Top Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-[#0a1020] px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-cyan-400/35 bg-cyan-500/15 text-cyan-300">
            <MapPin className="h-4.5 w-4.5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-white">
              MYRA Interactive Google Maps
            </h2>
            <p className="text-[11px] text-slate-400">
              {locationLabel} · Zoom {zoom} · Heading {heading}° ·{' '}
              {mapType === 'satellite' ? 'Satellite' : 'Roadmap'}
            </p>
          </div>
        </div>

        {/* Search Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runPlaceTextSearch(searchInput);
          }}
          className="flex min-w-[220px] flex-1 items-center gap-1.5 sm:max-w-md"
        >
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search place (e.g. Kolkata, Taj Mahal)..."
              aria-label="Search location on Google Maps"
              className="h-9 w-full rounded-xl border border-white/12 bg-[#050811] pr-3 pl-8 text-xs text-white placeholder:text-slate-500 focus:border-cyan-400/50 focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searchBusy || !searchInput.trim()}
            className="inline-flex h-9 items-center gap-1.5 rounded-xl border border-cyan-400/40 bg-cyan-500/20 px-3 text-xs font-medium text-cyan-100 hover:bg-cyan-500/30 disabled:opacity-50"
          >
            {searchBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Search className="h-3.5 w-3.5" />
            )}
            <span>Find</span>
          </button>
        </form>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen map' : 'Fullscreen map'}
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-slate-200 hover:border-white/25 hover:text-white"
          >
            {isFullscreen ? (
              <Minimize2 className="h-4 w-4" />
            ) : (
              <Maximize2 className="h-4 w-4" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Maps dashboard"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/12 bg-white/[0.04] text-slate-200 hover:border-rose-400/40 hover:text-rose-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Main Content: Map Viewport + Control Dashboard */}
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        {/* Interactive Google Map Viewport */}
        <div className="relative min-h-[320px] flex-1 bg-[#050811]">
          <GoogleMap
            mapId={MAPS_MAP_ID}
            defaultCenter={DEFAULT_CENTER}
            defaultZoom={DEFAULT_ZOOM}
            mapTypeId={mapType}
            gestureHandling="greedy"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            onCameraChanged={(ev) => {
              const nextZoom = Math.round(ev.detail.zoom);
              const nextHeading = normalizeHeadingDeg(ev.detail.heading ?? 0);
              if (nextZoom !== zoomRef.current) {
                zoomRef.current = nextZoom;
                setZoom(nextZoom);
              }
              if (nextHeading !== headingRef.current) {
                headingRef.current = nextHeading;
                setHeading(nextHeading);
              }
            }}
            style={{ width: '100%', height: '100%' }}
          >
            {currentUserLoc && (
              <AdvancedMarker
                position={currentUserLoc}
                title="Your Current Location"
                zIndex={40}
              >
                <Pin
                  background="#10b981"
                  borderColor="#ecfdf5"
                  glyphColor="#022c22"
                  scale={1.15}
                />
              </AdvancedMarker>
            )}

            {places.map((place) => (
              <PlaceMarkerWithRef
                key={place.id}
                place={place}
                isSelected={selectedPlace?.id === place.id}
                onSelect={(item, marker) => {
                  setSelectedPlace(item);
                  setSelectedAnchor(marker);
                }}
              />
            ))}

            {selectedPlace && selectedAnchor && (
              <InfoWindow
                anchor={selectedAnchor}
                onCloseClick={() => {
                  setSelectedPlace(null);
                  setSelectedAnchor(null);
                }}
              >
                <div className="max-w-[240px] p-1 text-slate-900">
                  <p className="text-xs font-bold leading-snug">
                    {selectedPlace.name}
                  </p>
                  <p className="mt-0.5 text-[11px] font-medium text-sky-700">
                    {selectedPlace.category}
                  </p>
                  <p className="mt-1 text-[11px] text-slate-600">
                    {selectedPlace.address}
                  </p>
                  {typeof selectedPlace.rating === 'number' && (
                    <p className="mt-1 flex items-center gap-1 text-[11px] font-semibold text-amber-600">
                      <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                      <span>{selectedPlace.rating.toFixed(1)}</span>
                      {selectedPlace.userRatingCount ? (
                        <span className="font-normal text-slate-500">
                          ({selectedPlace.userRatingCount})
                        </span>
                      ) : null}
                    </p>
                  )}
                  {selectedPlace.googleMapsUri && (
                    <a
                      href={selectedPlace.googleMapsUri}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-sky-700 hover:underline"
                    >
                      <span>Open in Google Maps</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </InfoWindow>
            )}
          </GoogleMap>

          {/* Map Overlay HUD Badges */}
          <div className="pointer-events-none absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2">
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#070b15]/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 shadow-lg">
              <Compass className="h-3.5 w-3.5 text-cyan-300" />
              <span className="font-mono-tabular">{heading}°</span>
            </div>
            <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#070b15]/90 px-2.5 py-1.5 text-[11px] font-medium text-slate-100 shadow-lg">
              <span>Zoom</span>
              <span className="font-mono-tabular text-cyan-300">{zoom}</span>
            </div>
            {mapsTelemetry.rotationModeActive && (
              <div className="pointer-events-auto flex items-center gap-1.5 rounded-xl border border-fuchsia-400/50 bg-fuchsia-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-fuchsia-100 shadow-lg">
                <RotateCw className="h-3.5 w-3.5 animate-spin" />
                <span>Rotation Mode: Move Hand Left / Right</span>
              </div>
            )}
          </div>

          {mapError && (
            <div className="absolute right-3 bottom-3 left-3 z-10 flex items-center justify-between gap-2 rounded-xl border border-rose-400/45 bg-rose-950/92 px-3 py-2 text-xs text-rose-100 shadow-xl sm:left-auto sm:max-w-md">
              <span>{mapError}</span>
              <button
                type="button"
                onClick={() => setMapError(null)}
                className="rounded-lg p-1 text-rose-200 hover:bg-white/10"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Right / Bottom Control Dashboard */}
        <aside className="flex max-h-[44dvh] w-full flex-col gap-3 overflow-y-auto border-t border-white/10 bg-[#0a1020] p-3.5 lg:max-h-none lg:w-[370px] lg:border-t-0 lg:border-l">
          {/* Quick Dual Control Toggles */}
          <section className="rounded-xl border border-white/10 bg-[#0d1428] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                Live Control Status
              </span>
              <span
                className={`rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                  mapGestureBadge === 'Rotating'
                    ? 'bg-fuchsia-500/25 text-fuchsia-200'
                    : mapGestureBadge === 'Active'
                      ? 'bg-emerald-500/25 text-emerald-200'
                      : mapGestureBadge === 'Paused'
                        ? 'bg-amber-500/25 text-amber-200'
                        : 'bg-slate-700/60 text-slate-300'
                }`}
              >
                Gesture: {mapGestureBadge}
              </span>
            </div>

            <div className="mt-2.5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={onToggleCamera}
                className={`flex min-h-[38px] items-center justify-between rounded-xl border px-2.5 text-xs font-medium ${
                  cameraStatus === 'active'
                    ? 'border-emerald-400/45 bg-emerald-500/18 text-emerald-100'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {cameraStatus === 'active' ? (
                    <Video className="h-3.5 w-3.5" />
                  ) : (
                    <VideoOff className="h-3.5 w-3.5" />
                  )}
                  <span>Camera</span>
                </span>
                <span>{cameraStatus === 'active' ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleGestureControl}
                className={`flex min-h-[38px] items-center justify-between rounded-xl border px-2.5 text-xs font-medium ${
                  dualControl.gestureControlEnabled
                    ? 'border-cyan-400/45 bg-cyan-500/18 text-cyan-100'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  <Hand className="h-3.5 w-3.5" />
                  <span>Hand Ctrl</span>
                </span>
                <span>{dualControl.gestureControlEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleVoiceControl}
                className={`flex min-h-[38px] items-center justify-between rounded-xl border px-2.5 text-xs font-medium ${
                  dualControl.voiceControlEnabled
                    ? 'border-cyan-400/45 bg-cyan-500/18 text-cyan-100'
                    : 'border-white/10 bg-white/[0.04] text-slate-300 hover:border-white/25'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {dualControl.voiceControlEnabled ? (
                    <Mic className="h-3.5 w-3.5" />
                  ) : (
                    <MicOff className="h-3.5 w-3.5" />
                  )}
                  <span>Voice Ctrl</span>
                </span>
                <span>{dualControl.voiceControlEnabled ? 'ON' : 'OFF'}</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  onToggleGesturePause(!mapsTelemetry.gestureControlActive)
                }
                disabled={!dualControl.gestureControlEnabled}
                className={`flex min-h-[38px] items-center justify-between rounded-xl border px-2.5 text-xs font-medium disabled:opacity-50 ${
                  mapsTelemetry.gestureControlActive
                    ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-100'
                    : 'border-amber-400/40 bg-amber-500/15 text-amber-100'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {mapsTelemetry.gestureControlActive ? (
                    <Play className="h-3.5 w-3.5" />
                  ) : (
                    <Pause className="h-3.5 w-3.5" />
                  )}
                  <span>Palm Gate</span>
                </span>
                <span>
                  {mapsTelemetry.gestureControlActive ? 'Active' : 'Paused'}
                </span>
              </button>
            </div>

            <div className="mt-2.5 rounded-lg border border-white/10 bg-[#060914] px-2.5 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-slate-400">Recognized Gesture</span>
                <span className="truncate font-semibold text-cyan-200">
                  {dualControl.currentGestureLabel}
                </span>
              </div>
              {dualControl.lowLightCompensation && (
                <div className="mt-1 flex items-center justify-between gap-2 text-[10px] text-amber-300">
                  <span>Lighting</span>
                  <span>Low-light boost active</span>
                </div>
              )}
              {dualControl.lastVoiceCommand && (
                <div className="mt-1 flex items-center justify-between gap-2 border-t border-white/10 pt-1">
                  <span className="text-slate-400">Last Voice</span>
                  <span className="truncate font-medium text-emerald-200">
                    {dualControl.lastVoiceCommand.intent}
                  </span>
                </div>
              )}
              {(dualControl.handDetectionError ||
                dualControl.voiceRecognitionError) && (
                <p className="mt-1.5 border-t border-white/10 pt-1 text-[10px] text-rose-300">
                  {dualControl.handDetectionError ||
                    dualControl.voiceRecognitionError}
                </p>
              )}
            </div>
          </section>

          {/* Optional Local Hand Tracking Camera Preview */}
          <section className="rounded-xl border border-white/10 bg-[#0d1428] p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
                Local Hand Landmark Preview
              </span>
              <button
                type="button"
                onClick={() => setShowCameraPreview((v) => !v)}
                className="text-[11px] font-medium text-cyan-300 hover:underline"
              >
                {showCameraPreview ? 'Hide' : 'Show'}
              </button>
            </div>

            {showCameraPreview && (
              <div className="relative mt-2 aspect-video w-full overflow-hidden rounded-lg border border-white/10 bg-[#050811]">
                {cameraStatus === 'active' ? (
                  <>
                    <video
                      ref={cameraVideoRef}
                      muted
                      playsInline
                      className={`h-full w-full object-cover ${
                        cameraFacingMode === 'user' ? '-scale-x-100' : ''
                      }`}
                    />
                    <canvas
                      ref={landmarkCanvasRef}
                      width={320}
                      height={180}
                      className="pointer-events-none absolute inset-0 h-full w-full"
                    />
                  </>
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-1.5 px-3 text-center text-[11px] text-slate-400">
                    <span>Camera is OFF (processed locally in browser)</span>
                    <button
                      type="button"
                      onClick={onToggleCamera}
                      className="rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-100"
                    >
                      Enable Camera
                    </button>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Map Navigation, View Mode, Rotation & Location Controls */}
          <section className="rounded-xl border border-white/10 bg-[#0d1428] p-3">
            <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
              Map Controls
            </span>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => applyViewMode('roadmap')}
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium ${
                  mapType === 'roadmap'
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                <Layers className="h-3.5 w-3.5" />
                <span>Roadmap</span>
              </button>
              <button
                type="button"
                onClick={() => applyViewMode('satellite')}
                className={`flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border text-xs font-medium ${
                  mapType === 'satellite'
                    ? 'border-cyan-400/50 bg-cyan-500/20 text-cyan-100'
                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25'
                }`}
              >
                <Navigation className="h-3.5 w-3.5" />
                <span>Satellite</span>
              </button>
            </div>

            <div className="mt-2 grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => applyZoomStep(1)}
                title="Zoom In"
                className="flex min-h-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40"
              >
                <ZoomIn className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => applyZoomStep(-1)}
                title="Zoom Out"
                className="flex min-h-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40"
              >
                <ZoomOut className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => applyHeading(headingRef.current - 45)}
                title="Rotate Left 45°"
                className="flex min-h-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => applyHeading(headingRef.current + 45)}
                title="Rotate Right 45°"
                className="flex min-h-[36px] items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-200 hover:border-cyan-400/40"
              >
                <RotateCw className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-2 grid grid-cols-2 gap-1.5">
              <button
                type="button"
                disabled={geoBusy}
                onClick={handleCurrentLocation}
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 text-xs font-medium text-emerald-100 hover:bg-emerald-500/25 disabled:opacity-60"
              >
                {geoBusy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <LocateFixed className="h-3.5 w-3.5" />
                )}
                <span>My Location</span>
              </button>
              <button
                type="button"
                onClick={handleResetMap}
                className="flex min-h-[36px] items-center justify-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2 text-xs font-medium text-slate-200 hover:border-white/25"
              >
                <Crosshair className="h-3.5 w-3.5" />
                <span>Reset Map</span>
              </button>
            </div>

            {/* Nearby Places Quick Filters */}
            <div className="mt-2.5 border-t border-white/10 pt-2.5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>Nearby Places</span>
                {nearbyBusy && <Loader2 className="h-3 w-3 animate-spin text-cyan-300" />}
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {NEARBY_CATEGORIES.map((cat) => (
                  <button
                    key={cat.primaryType}
                    type="button"
                    disabled={nearbyBusy}
                    onClick={() => void runNearbySearch(cat.primaryType)}
                    className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-1 text-[11px] text-slate-200 hover:border-cyan-400/40 hover:text-cyan-100 disabled:opacity-50"
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>
          </section>

          {/* Gesture Mapping Guide */}
          <section className="rounded-xl border border-white/10 bg-[#0d1428] p-3">
            <span className="text-[11px] font-semibold tracking-wider text-slate-300 uppercase">
              Hand Gestures for Google Maps
            </span>
            <div className="mt-2 space-y-1.5">
              {MAP_GESTURE_GUIDE.map((item) => (
                <div
                  key={item.gesture}
                  className="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-[#060914] px-2.5 py-1.5 text-[11px]"
                >
                  <div>
                    <p className="font-semibold text-cyan-200">{item.gesture}</p>
                    <p className="text-[10px] text-slate-400">{item.pose}</p>
                  </div>
                  <p className="max-w-[160px] text-right text-slate-200">
                    {item.action}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

export function GoogleMapsModal(props: GoogleMapsModalProps) {
  const { open, onClose } = props;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = containerRef.current;
    if (!isFullscreen) {
      setIsFullscreen(true);
      if (el && typeof el.requestFullscreen === 'function') {
        void el.requestFullscreen().catch(() => {});
      }
    } else {
      setIsFullscreen(false);
      if (document.fullscreenElement && document.exitFullscreen) {
        void document.exitFullscreen().catch(() => {});
      }
    }
  }, [isFullscreen]);

  if (!open) return null;

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-label="MYRA Interactive Google Maps Dashboard"
      className={`fixed inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm ${
        isFullscreen ? 'p-0' : 'p-2 sm:p-4'
      }`}
    >
      {!MAPS_API_KEY ? (
        <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#0b1020] p-6 text-center text-slate-200 shadow-2xl">
          <MapPin className="mx-auto h-8 w-8 text-amber-300" />
          <h3 className="mt-3 text-base font-semibold text-white">
            Google Maps API Key Required
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-slate-300">
            Configure{' '}
            <code className="rounded bg-white/10 px-1.5 py-0.5 text-amber-200">
              VITE_GOOGLE_MAPS_API_KEY
            </code>{' '}
            in AI Studio Secrets and restart the server to load the interactive
            Google Map.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="mt-4 inline-flex min-h-[40px] items-center justify-center rounded-xl border border-white/15 bg-white/10 px-4 text-xs font-semibold text-white hover:bg-white/15"
          >
            Close
          </button>
        </div>
      ) : (
        <APIProvider
          apiKey={MAPS_API_KEY}
          libraries={['places', 'geometry', 'marker']}
          language="en"
        >
          <MapsDashboardInner
            mapsCommand={props.mapsCommand}
            mapsTelemetry={props.mapsTelemetry}
            dualControl={props.dualControl}
            cameraStatus={props.cameraStatus}
            cameraFacingMode={props.cameraFacingMode}
            cameraStream={props.cameraStream}
            subscribeHandLandmarks={props.subscribeHandLandmarks}
            subscribeHandPose={props.subscribeHandPose}
            onToggleCamera={props.onToggleCamera}
            onToggleGestureControl={props.onToggleGestureControl}
            onToggleVoiceControl={props.onToggleVoiceControl}
            onToggleGesturePause={props.onToggleGesturePause}
            onTelemetryChange={props.onTelemetryChange}
            onClose={onClose}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
          />
        </APIProvider>
      )}
    </div>
  );
}
