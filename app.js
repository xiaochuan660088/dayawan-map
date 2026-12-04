'use strict';

const { communities, landmarks } = window.rentalMapData;
const $ = (id) => document.getElementById(id);
const roadUrl = 'https://webrd0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
const satelliteUrl = 'https://webst0{s}.is.autonavi.com/appmaptile?style=6&x={x}&y={y}&z={z}';
const labelsUrl = 'https://webst0{s}.is.autonavi.com/appmaptile?lang=zh_cn&size=1&scale=1&style=8&x={x}&y={y}&z={z}';
const attribution = '高德地图 / <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>（边界）';
const tileOptions = { subdomains: '1234', maxNativeZoom: 18, maxZoom: 19 };
const map = L.map('map', { zoomControl: false, minZoom: 8, maxZoom: 19 });
map.attributionControl.setPrefix(false);
map.attributionControl.addAttribution(attribution);
L.control.zoom({ position: 'bottomright', zoomInTitle: '放大', zoomOutTitle: '缩小' }).addTo(map);

const road = L.tileLayer(roadUrl, tileOptions);
const satellite = L.tileLayer(satelliteUrl, tileOptions);
const annotations = L.tileLayer(labelsUrl, tileOptions);
let base = road;
let loadedTiles = 0;
for (const layer of [road, satellite]) {
    layer.on('tileload', () => {
        if (layer !== base) return;
        loadedTiles++;
        $('tile-status').hidden = true;
    });
    layer.on('loading', () => {
        if (layer === base) loadedTiles = 0;
    });
    layer.on('load', () => {
        if (layer === base) $('tile-status').hidden = loadedTiles > 0;
    });
}
base.addTo(map);

function setBase(next) {
    if (base === next) return;
    map.removeLayer(base);
    map.removeLayer(annotations);
    base = next;
    loadedTiles = 0;
    $('tile-status').hidden = true;
    base.addTo(map);
    if (base === satellite) annotations.addTo(map);
    $('road').setAttribute('aria-pressed', base === road);
    $('sat').setAttribute('aria-pressed', base === satellite);
}
$('road').onclick = () => setBase(road);
$('sat').onclick = () => setBase(satellite);

function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
}

const media = window.matchMedia('(min-width: 780px)');
const colors = { pick: '#ac461e', sea: '#11799f', grey: '#697883' };
const mapItems = [];
let detailCommunity = null;
let focusOrigin = null;
let flight = null;

function icon(kind, symbol, size) {
    return L.divIcon({ className: 'pin ' + kind, html: symbol, iconSize: [size, size] });
}

function showDetails(community, origin, listing) {
    detailCommunity = community;
    focusOrigin = origin;
    const content = $('detail-content');
    const title = element('h2', (community.status === 'pick' ? '★ ' : '') + community.name);
    title.id = 'detail-title';
    const border = community.approximate ? '范围为大致' : 'OSM 小区范围';
    const meta = element('p', [community.area, community.view, community.overBudget ? '超预算' : '', border].filter(Boolean).join(' · '), 'detail-meta');
    const ranges = element('div', undefined, 'ranges');
    ranges.append(element('div', '两房　' + community.ranges[0]), element('div', '三房　' + community.ranges[1]));
    content.replaceChildren(title, meta, element('p', community.amenities, 'detail-note'), ranges);
    if (community.note) content.append(element('p', community.note, 'detail-note'));
    content.append(element('p', '挂牌房源', 'list-head'));
    if (!community.listings.length) content.append(element('p', '本次仅收录价格参考。', 'detail-note'));
    for (const rental of community.listings) {
        const card = element('article', undefined, 'rental');
        const heading = [
            rental.section, rental.rooms + '房', rental.size && rental.size + '㎡',
            '¥' + rental.price.toLocaleString('zh-CN') + '/月', rental.top && '★',
        ].filter(Boolean).join(' · ');
        card.append(element('strong', heading, 'price'));
        card.append(element('p', [rental.view, rental.note, rental.date].filter(Boolean).join(' · '), 'rental-sub'));
        if (rental.url) {
            const link = element('a', rental.source + '挂牌');
            link.href = rental.url;
            link.target = '_blank';
            link.rel = 'noopener noreferrer';
            card.append(link);
        } else if (rental.source) {
            card.append(element('p', rental.source + ' · 暂无链接', 'rental-sub'));
        }
        if (rental === listing) card.classList.add('selected-rental');
        content.append(card);
    }
    $('detail').hidden = false;
    $('close-detail').focus({ preventScroll: true });
    content.scrollTop = 0;
}

function closeDetails(restoreFocus = false) {
    $('detail').hidden = true;
    detailCommunity = null;
    if (restoreFocus && focusOrigin?.isConnected) {
        const target = $('choice-body').hidden && focusOrigin.closest('#list') ? $('collapse') : focusOrigin;
        target.focus({ preventScroll: true });
    }
    focusOrigin = null;
}

function cancelFlight() {
    if (!flight) return;
    map.off('moveend', flight);
    flight = null;
    map.stop();
}

for (const community of communities) {
    const marker = L.marker(community.center, {
        icon: icon(community.status, community.status === 'pick' ? '★' : '', community.status === 'pick' ? 26 : 18),
        title: community.name, alt: community.name, zIndexOffset: community.status === 'pick' ? 100 : 0,
    });
    const options = { bubblingMouseEvents: false, color: colors[community.status], fillOpacity: .23, weight: 2, dashArray: community.approximate ? '6 5' : undefined };
    const border = community.polygons
        ? L.polygon(community.polygons, options)
        : L.circle(community.center, { ...options, radius: community.radius });
    const group = L.featureGroup([border, marker]).addTo(map);
    group.on('click', (event) => {
        cancelFlight();
        showDetails(community, event.sourceTarget.getElement?.());
    });
    mapItems.push({ community, marker, group, border });
}

for (const landmark of landmarks) {
    const marker = L.marker(landmark.center, {
        icon: icon('landmark', landmark.shop ? '购' : '◆', 17),
        title: landmark.name, alt: landmark.name, zIndexOffset: -100,
    });
    marker.bindTooltip(landmark.name, { direction: 'top', className: 'name' });
    marker.on('click', () => marker.openTooltip());
    marker.addTo(map);
}

function updateLabels() {
    const show = map.getZoom() >= 12;
    for (const { community, marker } of mapItems) {
        if (show && !marker.getTooltip()) {
            const label = community.short || community.name;
            marker.bindTooltip(label + (community.overBudget ? ' · 超预算' : ''), {
                permanent: true, direction: community.labelDirection || 'top',
                offset: [0, -6], className: 'name',
            });
        } else if (!show && marker.getTooltip()) {
            marker.unbindTooltip();
        }
    }
}
map.on('zoomend', updateLabels);

function fitAll(includeGrey) {
    cancelFlight();
    closeDetails();
    const bounds = L.latLngBounds([]);
    for (const { community, border } of mapItems) {
        if (community.status !== 'grey' || (includeGrey && $('grey').checked)) bounds.extend(community.radius ? community.center : border.getBounds());
    }
    map.fitBounds(bounds, { paddingTopLeft: [25, 65], paddingBottomRight: [25, 54], maxZoom: 13, animate: false });
}
$('fit').onclick = () => fitAll(true);
$('grey').onchange = () => {
    const show = $('grey').checked;
    for (const { community, group } of mapItems) {
        if (community.status !== 'grey') continue;
        if (show) group.addTo(map);
        else map.removeLayer(group);
    }
    if (!show && detailCommunity?.status === 'grey') closeDetails();
};

let collapsed = false;
function setCollapsed(next) {
    collapsed = next;
    const isCollapsed = collapsed && !media.matches;
    $('choice-body').hidden = isCollapsed;
    $('collapse').textContent = isCollapsed ? '展开' : '收起';
    $('collapse').setAttribute('aria-expanded', !isCollapsed);
    map.invalidateSize({ pan: false });
}
$('collapse').onclick = () => setCollapsed(!collapsed);
media.addEventListener('change', () => setCollapsed(collapsed));
new ResizeObserver(() => map.invalidateSize({ pan: false })).observe($('map'));

function selectListing(community, listing, row) {
    cancelFlight();
    closeDetails();
    if (community.status === 'grey' && !$('grey').checked) {
        $('grey').checked = true;
        $('grey').dispatchEvent(new Event('change'));
    }
    if (!media.matches) setCollapsed(true);
    const reveal = () => {
        flight = null;
        showDetails(community, row, listing);
    };
    if (map.getZoom() === 16 && map.getCenter().distanceTo(community.center) < 2) {
        reveal();
        return;
    }
    flight = reveal;
    map.once('moveend', flight);
    map.flyTo(community.center, 16, { duration: .65 });
}
$('close-detail').onclick = () => closeDetails(true);
map.on('click', () => {
    cancelFlight();
    closeDetails();
});
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && detailCommunity) closeDetails(true);
});

const listings = communities.flatMap((community) => community.listings.map((listing) => ({ community, listing })))
    .sort((a, b) => a.listing.price - b.listing.price);
let roomFilter = 0;

function renderChoices() {
    const limit = Number($('budget').value);
    const seaOnly = $('sea-only').checked;
    const rows = listings.filter(({ listing }) =>
        listing.price <= limit && (!roomFilter || listing.rooms === roomFilter) &&
        (!seaOnly || listing.sea)
    ).map(({ community, listing }) => {
        const row = element('button', undefined, 'row');
        const name = element('span', community.name + ' · ' + listing.rooms + '房', 'row-name');
        if (listing.top) name.append(element('span', ' ★', 'first'));
        const meta = element('span', undefined, 'row-meta');
        meta.append(element('span', listing.view, listing.sea ? 'badge' : 'badge unknown'));
        if (listing.section) meta.append(' · ' + listing.section);
        if (listing.size) meta.append(' · ' + listing.size + '㎡');
        row.append(name, element('span', '¥' + listing.price.toLocaleString('zh-CN'), 'price'), meta);
        row.onclick = () => selectListing(community, listing, row);
        return row;
    });
    $('count').textContent = rows.length + ' 套符合';
    $('list').replaceChildren(...(rows.length ? rows : [element('p', '当前条件下没有挂牌房源。', 'empty')]));
    $('list').scrollTop = 0;
}

for (const button of document.querySelectorAll('[data-rooms]')) {
    button.onclick = () => {
        roomFilter = Number(button.dataset.rooms);
        for (const option of document.querySelectorAll('[data-rooms]')) {
            option.setAttribute('aria-pressed', option === button);
        }
        renderChoices();
    };
}
$('budget').onchange = renderChoices;
$('sea-only').onchange = renderChoices;
fitAll(false);
updateLabels();
renderChoices();
