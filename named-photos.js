/* Private photo packs: exact identities only; no network and no new bottles. */
(function (root) {
  'use strict';
  function key(value) {
    return String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }
  function identity(item) { return item.category + ':' + key(item.name); }
  function validate(pack) {
    if (!pack || pack.app !== 'cellar' || pack.kind !== 'named-photos' || pack.version !== 1 ||
        !Array.isArray(pack.photos) || !pack.photos.length || pack.photos.length > 500) throw Error('Invalid named photo pack.');
    if (pack.photos.reduce(function (total, item) { return total + (typeof item?.image === 'string' ? item.image.length : 0); }, 0) > 32000000) throw Error('Photo pack is too large; split it into parts.');
    pack.photos.forEach(function (item) {
      if (!item || !['wine', 'sake', 'liquor'].includes(item.category) || typeof item.name !== 'string' ||
          !key(item.name) || item.name.length > 240 || typeof item.image !== 'string' || item.image.length > 4000000 ||
          !/^data:image\/(jpeg|png|webp|gif);base64,(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(item.image)) throw Error('Invalid photo identity or image.');
    });
    return pack.photos;
  }
  function plan(pack, bottles) {
    var photos = validate(pack), entries = new Map(), targets = new Map(), ids = new Map();
    photos.forEach(function (item) { var k = identity(item); entries.set(k, (entries.get(k) || 0) + 1); });
    bottles.forEach(function (bottle, index) {
      if (!bottle || typeof bottle.name !== 'string' || typeof bottle.id !== 'string' || !bottle.id) return;
      var k = identity(bottle); if (!targets.has(k)) targets.set(k, []); targets.get(k).push(index);
      ids.set(bottle.id, (ids.get(bottle.id) || 0) + 1);
    });
    return photos.map(function (item) {
      var k = identity(item), matches = targets.get(k) || [], reason = 'ready', index = matches[0];
      if (entries.get(k) !== 1) reason = 'duplicate-in-pack';
      else if (!matches.length) reason = 'unmatched';
      else if (matches.length !== 1 || ids.get(bottles[index].id) !== 1) reason = 'ambiguous';
      else if (bottles[index].photo || bottles[index].photoId) reason = 'existing-photo';
      return { item: item, index: index, reason: reason };
    });
  }
  var api = { key: key, plan: plan, validate: validate };
  root.CellarNamedPhotos = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
