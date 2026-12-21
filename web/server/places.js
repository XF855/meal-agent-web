export function makeMapsUrl(placeId, name, lat, lng, googleMapsUri) {
  if (googleMapsUri) return googleMapsUri
  if (lat != null && lng != null) {
    const label = name ? encodeURIComponent(name) : ''
    return 'https://www.google.com/maps?q=' + lat + ',' + lng + (label ? '+(' + label + ')' : '')
  }
  const base = 'https://www.google.com/maps/search/?api=1&query_place_id=' + placeId
  return name ? base + '&query=' + encodeURIComponent(name) : base
}

// ---------------- Google Places (New) ----------------
// 文档：https://developers.google.com/maps/documentation/places/web-service/nearby-search
// 注意用的是 v1 endpoint（新版），FieldMask 精确挑字段控成本
export async function fetchNearbyRestaurants(loc, radius = 3000) {
  const key = process.env.GOOGLE_PLACES_API_KEY
  if (!key) return []

  // 场景=餐厅：涵盖堂食 + 外卖 + 快餐，3000m 半径（大陆 Google 数据稀疏）

  const includedTypes = ['restaurant', 'meal_takeaway', 'fast_food_restaurant', 'cafe', 'bakery']
  const body = {
    includedTypes,
    maxResultCount: 20,
    locationRestriction: {
      circle: {
        center: { latitude: loc.lat, longitude: loc.lng },
        radius
      }
    },
    rankPreference: 'DISTANCE',
    languageCode: 'zh-CN'
  }
  const fieldMask = [
    'places.id',
    'places.displayName',
    'places.primaryType',
    'places.types',
    'places.rating',
    'places.userRatingCount',
    'places.priceLevel',
    'places.location',
    'places.formattedAddress',
    'places.currentOpeningHours.openNow',
    'places.googleMapsUri'
  ].join(',')

  const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
    method: 'POST',
    signal: AbortSignal.timeout(5000),
    headers: {
      'content-type': 'application/json',
      'X-Goog-Api-Key': key,
      'X-Goog-FieldMask': fieldMask
    },
    body: JSON.stringify(body)
  })
  if (!res.ok) {
    const text = await res.text().catch(() => '')
    throw new Error('places_http_' + res.status + ' ' + text.slice(0, 200))
  }
  const data = await res.json()
  const rawPlaces = (data && data.places) || []

  return (
    rawPlaces
      .filter((p) => p && p.id && p.location && p.displayName && p.currentOpeningHours?.openNow !== false)
      .map((p) => {
        const dm = haversineMeters(loc.lat, loc.lng, p.location.latitude, p.location.longitude)
        return {
          placeId: p.id || '',
          name: (p.displayName && p.displayName.text) || '',
          lat: p.location.latitude,
          lng: p.location.longitude,
          primaryType: p.primaryType || (p.types && p.types[0]) || '',
          types: (p.types || []).slice(0, 4),
          rating: p.rating || null,
          userRatingCount: p.userRatingCount || 0,
          priceLevel: p.priceLevel || null,
          openNow: !!(p.currentOpeningHours && p.currentOpeningHours.openNow),
          address: p.formattedAddress || '',
          distanceMeters: Math.round(dm),
          googleMapsUri: p.googleMapsUri || ''
        }
      })
      // 大陆 Google Places 覆盖稀疏，放宽评级和评分数阈值
      .filter((p) => (p.rating || 0) >= 3.0 && p.userRatingCount >= 3)
      // 排序：先按评分再按距离
      .sort((a, b) => b.rating - a.rating || a.distanceMeters - b.distanceMeters)
      .slice(0, 8)
  )
}

function haversineMeters(lat1, lng1, lat2, lng2) {
  const R = 6371000
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1),
    dLng = toRad(lng2 - lng1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(a))
}
// ---------------- /Google Places ----------------
