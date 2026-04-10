// ISS Dashboard - Mission Control JavaScript
// APIs: WhereTheISS.at (position), Open Notify (crew)

// Configuration
const API_ENDPOINTS = {
    ISS_POSITION: 'https://api.wheretheiss.at/v1/satellites/25544',
// Usamos un proxy para evitar errores de CORS y Mixed Content
ISS_CREW: 'https://api.allorigins.win/get?url=' + encodeURIComponent('http://api.open-notify.org/astros.json')
};

const REFRESH_INTERVAL = 5000; // 5 seconds

// Orbital constants (average ISS values)
const ORBITAL_DATA = {
    AVG_ALTITUDE: 420, // km
    AVG_VELOCITY: 7.66, // km/s
    ORBIT_PERIOD_MINUTES: 92.68, // minutes per orbit
    ORBITS_PER_DAY: 15.54 // approximately
};

// State
let map = null;
let issMarker = null;
let issIcon = null;
let lastPosition = null;

// Initialize the dashboard
document.addEventListener('DOMContentLoaded', () => {
    initMap();
    fetchISSData();
    fetchCrewData();

    // Set up auto-refresh
    setInterval(() => {
        fetchISSData();
        fetchCrewData();
    }, REFRESH_INTERVAL);
});

// Initialize Leaflet Map
function initMap() {
    // Start with a view that shows most of the Earth
    map = L.map('iss-map', {
        center: [20, 0],
        zoom: 2,
        minZoom: 1,
        maxZoom: 8,
        zoomControl: true,
        attributionControl: true
    });

    // Dark themed tile layer
    L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
        subdomains: 'abcd',
        maxZoom: 19
    }).addTo(map);

    // Create custom ISS marker icon
    issIcon = L.divIcon({
        className: 'iss-marker',
        html: `
            <div style="
                font-size: 24px;
                filter: drop-shadow(0 0 10px #00d4ff);
                animation: pulse-marker 2s ease-in-out infinite;
            ">🛰️</div>
        `,
        iconSize: [30, 30],
        iconAnchor: [15, 15]
    });

    // Add initial marker at a default position
    issMarker = L.marker([0, 0], { icon: issIcon }).addTo(map);

    // Add popup to the marker
    issMarker.bindPopup(`
        <div style="font-family: 'Rajdhani', sans-serif; text-align: center;">
            <strong style="color: #00d4ff; font-size: 14px;">ISS Position</strong>
        </div>
    `);

    // Add CSS animation for marker
    const style = document.createElement('style');
    style.textContent = `
        @keyframes pulse-marker {
            0%, 100% { transform: scale(1); }
            50% { transform: scale(1.1); }
        }
    `;
    document.head.appendChild(style);
}

// Fetch ISS position data
async function fetchISSData() {
    try {
        const response = await fetch(API_ENDPOINTS.ISS_POSITION);
        if (!response.ok) throw new Error('Failed to fetch ISS position');

        const data = await response.json();
        updatePositionDisplay(data);
        updateOrbitalData(data);
        updateMapPosition(data);
        updateLastUpdateTime();
    } catch (error) {
        console.error('Error fetching ISS position:', error);
        showError('latitude', 'Connection Error');
        showError('longitude', 'Connection Error');
    }
}

// Fetch crew data
async function fetchCrewData() {
    try {
        const response = await fetch(API_ENDPOINTS.ISS_CREW);
        if (!response.ok) throw new Error('Failed to fetch crew data');

        const proxyData = await response.json();
        // Extraemos los datos reales del contenido del proxy
        const data = JSON.parse(proxyData.contents); 
        
        updateCrewDisplay(data);
    } catch (error) {
        console.error('Error fetching crew data:', error);
        document.getElementById('crew-list').innerHTML = `
            <div class="error-message">
                Unable to load crew data. Please try again.
            </div>
        `;
    }
}

// Update position display
function updatePositionDisplay(data) {
    const lat = data.latitude.toFixed(4);
    const lon = data.longitude.toFixed(4);

    document.getElementById('latitude').textContent = lat;
    document.getElementById('longitude').textContent = lon;

    lastPosition = { lat: data.latitude, lon: data.longitude };
}

// Update orbital parameters display
function updateOrbitalData(data) {
    // Calculate some values from the API data
    const altitude = data.altitude ? parseFloat(data.altitude).toFixed(1) : ORBITAL_DATA.AVG_ALTITUDE;
    const velocity = data.velocity ? (parseFloat(data.velocity) / 3600).toFixed(2) : ORBITAL_DATA.AVG_VELOCITY; // Convert km/h to km/s

    document.getElementById('altitude').textContent = altitude;
    document.getElementById('velocity').textContent = velocity;
    document.getElementById('period').textContent = ORBITAL_DATA.ORBIT_PERIOD_MINUTES;
    document.getElementById('orbits-per-day').textContent = ORBITAL_DATA.ORBITS_PER_DAY;
}

// Update map position
function updateMapPosition(data) {
    const { latitude, longitude } = data;

    // Update marker position
    if (issMarker) {
        issMarker.setLatLng([latitude, longitude]);

        // Update popup content
        issMarker.getPopup().setContent(`
            <div style="font-family: 'Rajdhani', sans-serif; text-align: center;">
                <strong style="color: #00d4ff; font-size: 14px;">ISS Position</strong><br>
                <span style="color: #9ca3af; font-size: 12px;">
                    ${latitude.toFixed(4)}°, ${longitude.toFixed(4)}°
                </span>
            </div>
        `);
    }

    // Smooth pan to follow ISS (only if it's not too far to avoid jarring movements)
    if (map && lastPosition) {
        const currentCenter = map.getCenter();
        const distance = map.distance(currentCenter, [latitude, longitude]);

        // Only pan if ISS is within reasonable view or very close to edge
        if (distance > 2000000) { // 2000km
            map.panTo([latitude, longitude], { animate: true, duration: 1 });
        }
    }

    // Draw ground track line (simplified - shows recent positions)
    drawGroundTrack(latitude, longitude);
}

// Ground track storage (last N positions)
const groundTrackPositions = [];
const MAX_TRACK_POINTS = 50;
let groundTrackLine = null;

function drawGroundTrack(lat, lon) {
    groundTrackPositions.push([lat, lon]);

    if (groundTrackPositions.length > MAX_TRACK_POINTS) {
        groundTrackPositions.shift();
    }

    // Remove old line
    if (groundTrackLine) {
        map.removeLayer(groundTrackLine);
    }

    // Draw new track
    if (groundTrackPositions.length > 1) {
        groundTrackLine = L.polyline(groundTrackPositions, {
            color: '#00d4ff',
            weight: 2,
            opacity: 0.6,
            dashArray: '5, 10',
            lineCap: 'round'
        }).addTo(map);
    }
}

// Update crew display
function updateCrewDisplay(data) {
    const crewList = document.getElementById('crew-list');
    const crewCount = document.getElementById('crew-count');

    if (!data.people || data.people.length === 0) {
        crewList.innerHTML = '<div class="error-message">No crew currently aboard</div>';
        crewCount.textContent = '0 astronauts';
        return;
    }

    crewCount.textContent = `${data.people.length} astronauts`;

    // Sort crew by craft (ISS first) and then by name
    const sortedCrew = [...data.people].sort((a, b) => {
        if (a.craft === 'ISS' && b.craft !== 'ISS') return -1;
        if (a.craft !== 'ISS' && b.craft === 'ISS') return 1;
        return a.name.localeCompare(b.name);
    });

    crewList.innerHTML = sortedCrew.map(member => {
        const nationality = getNationalityFromName(member.name);
        const avatar = getAvatarForNationality(nationality.emoji);

        return `
            <div class="crew-member">
                <div class="crew-avatar">${avatar}</div>
                <div class="crew-details">
                    <div class="crew-name">${escapeHtml(member.name)}</div>
                    <div class="crew-nationality">
                        <span>${nationality.emoji}</span>
                        <span>${nationality.country}</span>
                        <span style="color: var(--accent-primary); margin-left: 0.5rem;">${escapeHtml(member.craft)}</span>
                    </div>
                </div>
            </div>
        `;
    }).join('');
}

// Get nationality from astronaut name (simplified heuristic)
function getNationalityFromName(name) {
    // Common astronaut name patterns by nationality
    const patterns = [
        { names: ['Russian', 'Russia'], emoji: '🇷🇺', country: 'Roscosmos' },
        { names: ['American', 'USA', 'United States'], emoji: '🇺🇸', country: 'NASA' },
        { names: ['Chinese', 'China'], emoji: '🇨🇳', country: 'CNSA' },
        { names: ['European', 'ESA', 'Europe'], emoji: '🇪🇺', country: 'ESA' },
        { names: ['Japanese', 'Japan', 'JAXA'], emoji: '🇯🇵', country: 'JAXA' },
        { names: ['Canadian', 'Canada', 'CSA'], emoji: '🇨🇦', country: 'CSA' }
    ];

    // Check for specific known astronauts
    const knownAstronauts = {
        // Russians
        'Oleg Kononenko': { emoji: '🇷🇺', country: 'Roscosmos' },
        'Nikolai Chub': { emoji: '🇷🇺', country: 'Roscosmos' },
        'Tracy Dyson': { emoji: '🇺🇸', country: 'NASA' },
        // Add more as needed
    };

    if (knownAstronauts[name]) {
        return knownAstronauts[name];
    }

    // Fallback: detect by name patterns
    const upperName = name.toUpperCase();

    // Russian names often have specific patterns
    if (/(OV|EV|IN|SKY|SKIY)$/.test(upperName) || /(OVICH|EVICH|OVNA|EVNA)$/.test(upperName)) {
        return { emoji: '🇷🇺', country: 'Roscosmos' };
    }

    // Default to NASA for most Western names
    return { emoji: '🇺🇸', country: 'NASA' };
}

function getAvatarForNationality(emoji) {
    return emoji;
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

// Update last update time
function updateLastUpdateTime() {
    const now = new Date();
    const timeString = now.toLocaleTimeString();
    document.getElementById('last-update').textContent = `Updated: ${timeString}`;
}

// Show error in a field
function showError(elementId, message) {
    const element = document.getElementById(elementId);
    if (element) {
        element.textContent = message;
        element.style.color = '#ef4444';
    }
}

// Utility: Format numbers with animation
function animateNumber(elementId, targetValue, decimals = 1) {
    const element = document.getElementById(elementId);
    if (!element) return;

    const currentValue = parseFloat(element.textContent) || 0;
    const increment = (targetValue - currentValue) / 20;
    let count = 0;

    const animate = () => {
        count++;
        const newValue = currentValue + (increment * count);

        if (count >= 20 || Math.abs(newValue - targetValue) < 0.01) {
            element.textContent = targetValue.toFixed(decimals);
        } else {
            element.textContent = newValue.toFixed(decimals);
            requestAnimationFrame(animate);
        }
    };

    animate();
}

// Log initialization
console.log('🛰️ ISS Dashboard initialized');
console.log('📡 Refresh interval:', REFRESH_INTERVAL / 1000, 'seconds');
console.log('🌍 Map initialized');
