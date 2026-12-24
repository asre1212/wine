/* Cellar 2.0 — local-first wine, sake and liquor journal */
(function () {
  'use strict';

  var APP_VERSION = '2.9.2';
  var NOTES_KEY = 'cellar.notes.v1';
  var NOTES_SAVED_AT_KEY = 'cellar.notes.savedAt.v1';
  var LAST_UPDATED_KEY = 'cellar.lastUpdated.v1';
  var PHOTO_DB = 'cellar.photos.v1';
  var PHOTO_STORE = 'photos';

  var TYPES = {
    wine: ['Red', 'White', 'Rosé', 'Sparkling', 'Dessert', 'Fortified', 'Orange', 'Other'],
    sake: ['Junmai', 'Junmai Ginjo', 'Junmai Daiginjo', 'Ginjo', 'Daiginjo', 'Honjozo', 'Nigori', 'Sparkling', 'Koshu', 'Other'],
    liquor: ['Bourbon', 'Whiskey', 'Scotch', 'Rye', 'Irish Whiskey', 'Japanese Whisky', 'Rum', 'Gin', 'Vodka', 'Tequila', 'Mezcal', 'Cognac', 'Brandy', 'Port', 'Liqueur', 'Other']
  };

  var WINE_STYLES = {
    Red: ['Pinot Noir', 'Cabernet Sauvignon', 'Merlot', 'Syrah / Shiraz', 'Zinfandel', 'Malbec', 'Sangiovese / Chianti', 'Nebbiolo / Barolo', 'Tempranillo / Rioja', 'Grenache / GSM', 'Bordeaux Blend', 'Red Blend', 'Other'],
    White: ['Chardonnay', 'Chablis', 'Sauvignon Blanc', 'Riesling', 'Pinot Grigio / Pinot Gris', 'Chenin Blanc', 'Viognier', 'Albariño', 'Grüner Veltliner', 'White Burgundy', 'White Blend', 'Other'],
    'Rosé': ['Provence Rosé', 'Pinot Noir Rosé', 'Grenache Rosé', 'Sparkling Rosé', 'Other'],
    Sparkling: ['Champagne', 'Cava', 'Prosecco', 'Crémant', 'Franciacorta', 'Sparkling Rosé', 'Other'],
    Dessert: ['Sauternes', 'Tokaji', 'Ice Wine', 'Late Harvest', 'Port-style Dessert', 'Other'],
    Fortified: ['Port', 'Sherry', 'Madeira', 'Marsala', 'Vermouth', 'Other'],
    Orange: ['Skin-contact White', 'Amber Wine', 'Other'],
    Other: ['Other']
  };

  var CATEGORY_LABELS = { wine: 'Wine', sake: 'Sake', liquor: 'Liquor' };
  var state = {
    category: 'wine',
    typeFilter: '',
    statusFilter: 'all',
    sortBy: 'rating-desc',
    search: '',
    bottles: [],
    draftPhoto: '',
    photoRemoved: false,
    photoRevision: 0,
    savingEntry: false,
    detailId: '',
    detailRevision: 0,
    entryBaseline: '',
    entryPhotoChanged: false,
    editingBottleVersion: '',
    batch: [],
    batchDelivery: null
  };
  var notesTimer = null;
  var notesRevision = 0;
  var modalStack = [];
  var modalOpeners = new WeakMap();

  function byId(id) { return document.getElementById(id); }
  function now() { return Date.now ? Date.now() : new Date().getTime(); }
  function uid() { return 'b_' + now().toString(36) + '_' + Math.random().toString(36).slice(2, 8); }
  function numberOrNull(value) {
    if (value === '' || value === null || typeof value === 'undefined') return null;
    var number = Number(value);
    return isFinite(number) ? number : null;
  }
  function escapeHtml(value) {
    return String(value === null || typeof value === 'undefined' ? '' : value)
      .replace(/[&<>"']/g, function (character) {
        return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character];
      });
  }
  function dateStamp() { return new Date().toISOString().slice(0, 10); }
  function formValue(form, name) {
    return form.elements[name] ? String(form.elements[name].value || '') : '';
  }

  function normalizeBottle(source) {
    source = source || {};
    var category = ['wine', 'sake', 'liquor'].indexOf(source.category) >= 0 ? source.category : 'wine';
    return {
      id: source.id || uid(),
      category: category,
      type: source.type || 'Other',
      subtype: category === 'wine' ? (source.subtype || '') : '',
      name: source.name || 'Untitled',
      cellar: !source.wantToTry && !!source.cellar,
      wantToTry: !!source.wantToTry,
      rating: numberOrNull(source.rating),
      notes: source.notes || '',
      tastingSources: Array.isArray(source.tastingSources) ? source.tastingSources.filter(function (item) { return item && typeof item.title === 'string' && typeof item.summary === 'string' && typeof item.url === 'string' && /^https:\/\//.test(item.url); }).slice(0,20) : [],
      photo: typeof source.photo === 'string' ? source.photo : '',
      photoId: source.photoId || (source.photo ? source.id : ''),
      price: numberOrNull(source.price),
      priceYear: numberOrNull(source.priceYear),
      yearBought: numberOrNull(source.yearBought),
      yearDrank: numberOrNull(source.yearDrank),
      createdAt: numberOrNull(source.createdAt) || now(),
      updatedAt: numberOrNull(source.updatedAt) || now()
    };
  }

  function loadBottles() {
    try {
      return CellarInboxCore.readCollection(localStorage).bottles.map(normalizeBottle);
    } catch (error) {
      console.error('Could not read Cellar data', error);
      return [];
    }
  }

  const autoBackup=window.AutoBackup.create({
    id:'cellar',name:'Cellar',
    read:async()=>{
      const {bottles,receipts}=CellarInboxCore.readCollection(localStorage);
      const notes=loadNotes(),voiceCorrections=window.CellarVoiceMemory?.exportData()||{version:1,entries:[]};
      const ids=[...new Set(bottles.map(b=>b.photoId).filter(Boolean))];
      const photos=(await Promise.all(ids.map(async id=>({id,image:await loadPhoto(id)})))).filter(p=>p.image);
      return {bottles,receipts,notes,voiceCorrections,photos};
    },
    validate:raw=>{
      if(!raw||!Array.isArray(raw.bottles)||!Array.isArray(raw.receipts)||!Array.isArray(raw.photos)||
         typeof raw.notes!=='string'||raw.bottles.some(b=>!b||typeof b.id!=='string'||typeof b.name!=='string')||
         raw.photos.some(p=>!p||typeof p.id!=='string'||typeof p.image!=='string'||!/^data:image\/(?:jpeg|png|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(p.image)))
          throw Error('Invalid Cellar recovery copy.');
      if(new Set(raw.bottles.map(b=>b.id)).size!==raw.bottles.length||new Set(raw.photos.map(p=>p.id)).size!==raw.photos.length)throw Error('Duplicate recovery IDs.');
      const bottles=raw.bottles.map(normalizeBottle),ids=new Set(bottles.map(b=>b.photoId));
      const voiceCorrections={version:1,entries:window.CellarVoiceMemory?.validate(raw.voiceCorrections)||[]};
      return {bottles,receipts:raw.receipts.map(CellarInboxCore.validateReceipt),notes:raw.notes,voiceCorrections,photos:raw.photos.filter(p=>ids.has(p.id))};
    },
    apply:async raw=>{
      const idMap=new Map(raw.photos.map(p=>[p.id,crypto.randomUUID()]));
      const bottles=raw.bottles.map(b=>({...b,photoId:idMap.get(b.photoId)||b.photoId}));
      const correctionKey=window.CellarVoiceMemory?.key,keys=[NOTES_KEY,...(correctionKey?[correctionKey]:[])];
      const previous=new Map(keys.map(k=>[k,localStorage.getItem(k)])),written=[];
      let photosStaged=false;
      try{
        await stagePhotos(raw.photos.map(p=>({id:idMap.get(p.id),image:p.image})));photosStaged=true;
        localStorage.setItem(NOTES_KEY,raw.notes);written.push(NOTES_KEY);
        if(correctionKey){localStorage.setItem(correctionKey,JSON.stringify(raw.voiceCorrections));written.push(correctionKey);}
        CellarInboxCore.saveBottles(localStorage,bottles,raw.receipts);
      }catch(e){
        let rollbackFailed=false;
        for(const k of written.reverse()){try{const v=previous.get(k);if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,v);}catch(_){rollbackFailed=true;}}
        if(photosStaged)await Promise.all([...idMap.values()].map(deletePhoto));
        if(rollbackFailed)throw Error(e.message+' Some fields could not be rolled back; keep this file and retry after freeing storage.');
        throw e;
      }
      adoptRestoredNotes(raw.notes);
      state.bottles=bottles;renderList();updateCount();
      if(correctionKey)window.dispatchEvent(new CustomEvent('cellar-voice-memory'));
      return true;
    }
  });
  byId('autoBackupBtn').onclick=()=>autoBackup.open();
  addEventListener('cellar-voice-memory',()=>autoBackup.capture());
  function persistBottles(nextBottles, receipts) {
    try {
      CellarInboxCore.saveBottles(localStorage, nextBottles, receipts);
      autoBackup.capture();
      return true;
    } catch (error) {
      console.error('Could not save Cellar data', error);
      toast('Could not save locally. Free storage or restore a backup, then retry. Nothing was deleted from GitHub.', 5000);
      return false;
    }
  }

  function toast(message, duration) {
    var element = byId('toast');
    if (!element) return;
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { element.classList.remove('show'); }, duration || 2200);
  }

  function topModal() {
    modalStack = modalStack.filter(function (modal) { return !modal.classList.contains('hidden'); });
    return modalStack[modalStack.length - 1];
  }

  function modalFocusables(modal) {
    return Array.from(modal.querySelectorAll('a[href],button,input,select,textarea,summary,[tabindex]')).filter(function (element) {
      return !element.disabled && element.tabIndex >= 0 && element.getClientRects().length > 0;
    });
  }

  function focusModal(modal) {
    var target = modal.querySelector('#detailTitle,#entryForm [name="name"],#notesArea') || modalFocusables(modal)[0] || modal.querySelector('[role="dialog"]') || modal;
    if (target.tabIndex < 0) target.setAttribute('tabindex', '-1');
    target.focus({ preventScroll: true });
  }

  function openModal(id) {
    var modal = byId(id);
    if (!modal) return;
    if (modal.classList.contains('hidden')) modalOpeners.set(modal, document.activeElement);
    modalStack = modalStack.filter(function (item) { return item !== modal; });
    modalStack.push(modal);
    modal.style.zIndex = String(50 + modalStack.length);
    modal.classList.remove('hidden');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    byId('detailModal').inert = modal.id !== 'detailModal' && !byId('detailModal').classList.contains('hidden');
    focusModal(modal);
  }

  function closeModal(modal, committed) {
    if (!modal) return;
    if (modal.id === 'entryModal' && !committed) {
      if (state.savingEntry) return;
      if ((entryFingerprint() !== state.entryBaseline || state.entryPhotoChanged) && !confirm('Discard unsaved bottle changes?')) return;
    }
    if (modal.id === 'detailModal') state.detailRevision += 1;
    if (modal.id === 'entryModal') {
      state.photoRevision += 1;
      window.dispatchEvent(new CustomEvent('cellar-entry-close'));
    }
    modal.classList.add('hidden');
    modal.setAttribute('aria-hidden', 'true');
    modalStack = modalStack.filter(function (item) { return item !== modal; });
    if (!topModal()) document.body.style.overflow = '';
    if (topModal() === byId('detailModal')) byId('detailModal').inert = false;
    var opener = modalOpeners.get(modal);
    if (opener && !opener.isConnected && opener.dataset && opener.dataset.id) {
      var id = opener.dataset.id;
      opener = Array.from(document.querySelectorAll('.card')).find(function (card) { return card.dataset.id === id; });
    }
    if (topModal() && (!opener || !topModal().contains(opener))) focusModal(topModal());
    else if (opener && opener.isConnected && opener.tabIndex >= 0 && !opener.closest('.modal.hidden')) opener.focus({ preventScroll: true });
    else if (topModal()) focusModal(topModal());
    else byId('addBtn').focus({ preventScroll: true });
  }

  function styleLabel(bottle) {
    if (bottle.category === 'wine' && bottle.subtype) return bottle.type + ' · ' + bottle.subtype;
    return bottle.type || 'Other';
  }

  function populateTypeFilter() {
    var select = byId('typeFilter');
    if (!select) return;
    var html = '<option value="">All types</option>';
    TYPES[state.category].forEach(function (type) {
      html += '<option value="' + escapeHtml(type) + '">' + escapeHtml(type) + '</option>';
    });
    select.innerHTML = html;
    select.value = state.typeFilter;
  }

  function filteredBottles() {
    var query = state.search.trim().toLowerCase();
    return state.bottles.filter(function (bottle) {
      if (bottle.category !== state.category) return false;
      if (state.typeFilter && bottle.type !== state.typeFilter) return false;
      if (state.statusFilter === 'drank' && (bottle.cellar || bottle.wantToTry)) return false;
      if (state.statusFilter === 'cellar' && !bottle.cellar) return false;
      if (state.statusFilter === 'wantToTry' && !bottle.wantToTry) return false;
      if (!query) return true;
      return String(bottle.name || '').toLowerCase().indexOf(query) >= 0 ||
        String(bottle.notes || '').toLowerCase().indexOf(query) >= 0 ||
        String(bottle.type || '').toLowerCase().indexOf(query) >= 0 ||
        String(bottle.subtype || '').toLowerCase().indexOf(query) >= 0;
    });
  }

  function ratingValue(bottle) {
    if (bottle.cellar || bottle.wantToTry || bottle.rating === null) return -1;
    return Number(bottle.rating);
  }

  function sortBottles(bottles) {
    return bottles.slice().sort(function (a, b) {
      var wantedOrder = Number(!!a.wantToTry) - Number(!!b.wantToTry);
      if (wantedOrder) return wantedOrder;
      if (state.sortBy === 'rating-asc') return ratingValue(a) - ratingValue(b) || a.name.localeCompare(b.name);
      if (state.sortBy === 'name') return a.name.localeCompare(b.name);
      if (state.sortBy === 'recent') return b.createdAt - a.createdAt;
      if (state.sortBy === 'yearDrank') return (b.yearDrank || 0) - (a.yearDrank || 0);
      return ratingValue(b) - ratingValue(a) || a.name.localeCompare(b.name);
    });
  }

  function computeRanks() {
    var groups = {};
    var ranks = {};
    state.bottles.forEach(function (bottle) {
      if (bottle.category !== state.category || bottle.cellar || bottle.wantToTry || bottle.rating === null) return;
      var key = styleLabel(bottle);
      if (!groups[key]) groups[key] = [];
      groups[key].push(bottle);
    });
    Object.keys(groups).forEach(function (key) {
      groups[key].sort(function (a, b) { return Number(b.rating) - Number(a.rating); });
      groups[key].forEach(function (bottle, index) { ranks[bottle.id] = index + 1; });
    });
    return ranks;
  }

  function orderedGroupNames(groups) {
    var result = [];
    // Wine returns through wineListHtml before this non-wine grouping helper is called.
    TYPES[state.category].forEach(function (type) { if (groups[type]) result.push(type); });
    Object.keys(groups).forEach(function (name) {
      if (name !== '__cellar__' && result.indexOf(name) < 0) result.push(name);
    });
    if (groups.__cellar__) result.push('__cellar__');
    return result;
  }

  function displayRating(value) {
    var number = Math.round(Number(value) * 100) / 100;
    return number % 1 === 0 ? number.toFixed(1) : String(number).replace(/0+$/, '').replace(/\.$/, '');
  }

  function cardHtml(bottle, rank) {
    var meta = [];
    var grouped = state.sortBy === 'rating-desc' || state.sortBy === 'rating-asc';
    if (!grouped || bottle.cellar) meta.push('<span class="badge">' + escapeHtml(bottle.subtype || bottle.type) + '</span>');
    if (bottle.yearDrank && !bottle.cellar && !bottle.wantToTry) meta.push('<span>Tasted ' + escapeHtml(bottle.yearDrank) + '</span>');
    if (bottle.yearBought) meta.push('<span>Bought ' + escapeHtml(bottle.yearBought) + '</span>');
    if (bottle.price !== null) meta.push('<span>$' + escapeHtml(bottle.price) + (bottle.priceYear ? ' · ' + escapeHtml(bottle.priceYear) : '') + '</span>');
    var metaHtml = meta.map(function (part, index) {
      return (index ? '<span class="sep"></span>' : '') + part;
    }).join('');
    var ratingHtml = bottle.wantToTry
      ? '<div class="rating-num unrated">To try</div>'
      : bottle.cellar || bottle.rating === null
      ? '<div class="rating-num unrated">' + (bottle.cellar ? 'Cellar' : '—') + '</div>'
      : '<div class="rating-num">' + escapeHtml(displayRating(bottle.rating)) + '</div><div class="rating-out">/5</div>';
    var rankLabel = rank ? '#' + String(rank) : (bottle.cellar ? '—' : '');
    var hasThumb = !!(bottle.photoId || bottle.photo);
    var thumbHtml = '';
    if (hasThumb) {
      // Legacy bottles may still carry the picture inline; newer ones load lazily from IndexedDB.
      thumbHtml = bottle.photo
        ? '<div class="card-thumb"><img alt="" src="' + escapeHtml(bottle.photo) + '" /></div>'
        : '<div class="card-thumb" data-photo-id="' + escapeHtml(bottle.photoId) + '"></div>';
    }
    return '<article class="card ' + (bottle.cellar ? 'cellar' : 'tasted') + (hasThumb ? ' has-thumb' : '') + '" data-id="' + escapeHtml(bottle.id) + '" tabindex="0" role="button" aria-label="View bottle details: ' + escapeHtml(bottle.name) + '">' +
      '<div class="card-rank">' + escapeHtml(rankLabel) + '</div>' +
      thumbHtml +
      '<div class="card-main"><h3 class="card-title">' + escapeHtml(bottle.name) + '</h3>' +
      '<div class="card-sub">' + metaHtml + '</div>' +
      (bottle.notes ? '<p class="card-notes">' + escapeHtml(bottle.notes) + '</p>' : '') + '</div>' +
      '<div class="card-rating">' + ratingHtml + '</div></article>';
  }

  function wineListHtml(bottles, ranks) {
    var types = Object.create(null);
    bottles.forEach(function (bottle) {
      var type = bottle.type || 'Other';
      var style = bottle.subtype || 'Other';
      if (!types[type]) types[type] = Object.create(null);
      if (!types[type][style]) types[type][style] = [];
      types[type][style].push(bottle);
    });
    var order = ['Red', 'White', 'Sparkling', 'Rosé', 'Dessert', 'Fortified', 'Orange', 'Other'];
    Object.keys(types).sort().forEach(function (type) { if (order.indexOf(type) < 0) order.push(type); });
    return order.filter(function (type) { return types[type]; }).map(function (type) {
      var styles = types[type];
      var styleOrder = (WINE_STYLES[type] || []).filter(function (style) { return style !== 'Other' && styles[style]; });
      Object.keys(styles).sort().forEach(function (style) {
        if (style !== 'Other' && styleOrder.indexOf(style) < 0) styleOrder.push(style);
      });
      if (styles.Other) styleOrder.push('Other');
      var count = Object.keys(styles).reduce(function (total, style) { return total + styles[style].length; }, 0);
      return '<section class="wine-type-group" aria-label="' + escapeHtml(type) + ' wines">' +
        '<h2 class="wine-type-heading">' + escapeHtml(type) + '<span class="wine-type-count">' + count + (count === 1 ? ' bottle' : ' bottles') + '</span></h2>' +
        styleOrder.map(function (style) {
          return '<section class="wine-style-group" aria-label="' + escapeHtml(style) + '">' +
            '<h3 class="group-header wine-style-heading">' + escapeHtml(style) + '</h3>' +
            '<div class="bottle-grid">' + styles[style].map(function (bottle) { return cardHtml(bottle, ranks[bottle.id]); }).join('') + '</div></section>';
        }).join('') + '</section>';
    }).join('');
  }

  function renderList() {
    populateTypeFilter();
    var list = byId('list');
    if (!list) return;
    var bottles = sortBottles(filteredBottles());
    if (!bottles.length) {
      list.innerHTML = '<div class="empty"><svg class="em-icon" viewBox="0 0 32 32"><use href="#bottle-icon"></use></svg>' +
        '<div>No bottles yet in <strong>' + CATEGORY_LABELS[state.category] + '</strong>.</div>' +
        '<div style="margin-top:6px;font-size:13px;">Tap + to add one.</div></div>';
      return;
    }
    var ranks = computeRanks();
    if (state.category === 'wine') {
      list.innerHTML = wineListHtml(bottles, ranks);
      hydrateCardThumbs();
      return;
    }
    if (state.sortBy !== 'rating-desc' && state.sortBy !== 'rating-asc') {
      list.innerHTML = '<div class="bottle-grid">' + bottles.map(function (bottle) { return cardHtml(bottle, ranks[bottle.id]); }).join('') + '</div>';
      hydrateCardThumbs();
      return;
    }
    var groups = {};
    bottles.forEach(function (bottle) {
      var key = bottle.cellar ? '__cellar__' : styleLabel(bottle);
      if (!groups[key]) groups[key] = [];
      groups[key].push(bottle);
    });
    list.innerHTML = orderedGroupNames(groups).map(function (name) {
      var label = name === '__cellar__' ? 'In cellar' : name.replace(/^[^·]+ · /, '');
      return '<div class="group-header">' + escapeHtml(label) + '</div>' +
        '<div class="bottle-grid">' + groups[name].map(function (bottle) { return cardHtml(bottle, ranks[bottle.id]); }).join('') + '</div>';
    }).join('');
    hydrateCardThumbs();
  }

  function updateCount() {
    var count = byId('statCount');
    if (count) count.textContent = String(state.bottles.length);
  }

  function populateTypeSelect(select, category, current) {
    if (!select) return;
    select.innerHTML = TYPES[category].map(function (type) {
      return '<option value="' + escapeHtml(type) + '">' + escapeHtml(type) + '</option>';
    }).join('');
    select.value = current || TYPES[category][0];
  }

  function parseBatchText(text, category) {
    category = TYPES[category] ? category : state.category;
    var source = String(text || '').trim();
    if (!source) return [];
    var entries = [];
    var marker = /(?:^|\n)\s*[-*]\s*\[([ xX])\]\s*/g;
    var matches = [];
    var match;
    while ((match = marker.exec(source))) matches.push({ start: match.index, end: marker.lastIndex, checked: match[1].toLowerCase() === 'x' });
    if (matches.length) {
      matches.forEach(function (item, index) {
        var end = index + 1 < matches.length ? matches[index + 1].start : source.length;
        entries.push({ raw: source.slice(item.end, end).trim(), cellar: item.checked });
      });
    } else {
      source.split(/\n\s*\n/.test(source) ? /\n\s*\n/ : /\n/).forEach(function (block) {
        if (block.trim()) entries.push({ raw: block.trim(), cellar: false });
      });
    }
    return entries.map(function (entry) {
      var raw = entry.raw.replace(/^[“"]|[”"]$/g, '').trim();
      var price = null;
      var rating = null;
      var priceRating = /\$\s*([\d,]+(?:\.\d+)?)\s*[–—-]\s*(\d(?:\.\d+)?)\s*\/\s*5/;
      var priceMatch = raw.match(priceRating);
      if (priceMatch) {
        price = Number(priceMatch[1].replace(/,/g, ''));
        rating = Number(priceMatch[2]);
        raw = raw.replace(priceMatch[0], ' ');
      }
      var trailingNotes = '';
      var trailingNoteMatch = raw.match(/\(([^()]*)\)\s*$/);
      if (trailingNoteMatch) {
        trailingNotes = trailingNoteMatch[1].trim();
        raw = raw.slice(0, trailingNoteMatch.index).trim();
      }
      raw = raw.replace(/\s+/g, ' ').trim();
      var period = raw.indexOf('.');
      var name = (period >= 0 ? raw.slice(0, period + 1) : raw).trim();
      var notes = (period >= 0 ? raw.slice(period + 1).trim() : '');
      if (trailingNotes) notes = [notes, trailingNotes].filter(Boolean).join(' · ');
      var style = '';
      var wineType = 'Other';
      if (category === 'wine') Object.keys(WINE_STYLES).some(function (type) {
        return WINE_STYLES[type].some(function (candidate) {
          if (candidate !== 'Other' && name.toLowerCase().indexOf(candidate.toLowerCase()) === 0) {
            style = candidate;
            wineType = type;
            return true;
          }
          return false;
        });
      });
      if (category !== 'wine') {
        var normalizedName = name.toLowerCase().replace(/whisky/g, 'whiskey');
        var detected = TYPES[category].slice().sort(function (a, b) { return b.length - a.length; }).find(function (type) {
          var words = type.toLowerCase().replace(/whisky/g, 'whiskey');
          return type !== 'Other' && new RegExp('(^|[^a-z])' + words + '([^a-z]|$)').test(normalizedName);
        });
        wineType = detected || 'Other';
      }
      return {
        category: category,
        type: wineType,
        subtype: style,
        name: name,
        notes: notes,
        price: price,
        rating: rating,
        cellar: entry.cellar && rating === null,
        wantToTry: false,
        reviewed: false
      };
    }).filter(function (entry) { return entry.name; });
  }

  function batchReviewed() {
    var included = state.batch.filter(function (entry) { return !entry.skip; });
    return included.length > 0 && included.every(function (entry) {
      var rating = numberOrNull(entry.rating);
      var price = numberOrNull(entry.price);
      return entry.reviewed && entry.name.trim() && TYPES[entry.category] && TYPES[entry.category].indexOf(entry.type) >= 0 &&
        (rating === null || (rating >= 0 && rating <= 5)) &&
        (price === null || price >= 0) && ['priceYear','yearBought','yearDrank'].every(function (key) { var year = numberOrNull(entry[key]); return year === null || (Number.isInteger(year) && year >= 1000 && year <= 9999); });
    });
  }

  function renderBatchReview() {
    var list = byId('batchReviewList');
    if (!list) return;
    list.innerHTML = state.batch.map(function (entry, index) {
      return '<article class="batch-review-card' + (entry.reviewed ? ' is-reviewed' : '') + '">' +
        '<div class="batch-card-heading"><strong>Bottle ' + (index + 1) + '</strong><button type="button" class="btn-ghost batch-review-toggle" data-batch-review="' + index + '">' + (entry.reviewed ? 'Reviewed ✓' : 'Mark reviewed') + '</button></div>' +
        '<label class="batch-field batch-cellar"><input type="checkbox" data-batch-index="' + index + '" data-batch-field="skip"' + (entry.skip ? ' checked' : '') + '> Skip this bottle</label>' +
        '<label class="batch-field">Name<input data-batch-index="' + index + '" data-batch-field="name" value="' + escapeHtml(entry.name) + '"></label>' +
        '<label class="batch-field">Category<select data-batch-index="' + index + '" data-batch-field="category">' + Object.keys(CATEGORY_LABELS).map(function (category) { return '<option value="' + category + '"' + (category === entry.category ? ' selected' : '') + '>' + CATEGORY_LABELS[category] + '</option>'; }).join('') + '</select></label>' +
        '<div class="batch-field-row"><label class="batch-field">Type<select data-batch-index="' + index + '" data-batch-field="type">' + TYPES[entry.category].map(function (type) { return '<option' + (type === entry.type ? ' selected' : '') + '>' + escapeHtml(type) + '</option>'; }).join('') + '</select></label>' +
        (entry.category === 'wine' ? '<label class="batch-field">Style<input data-batch-index="' + index + '" data-batch-field="subtype" value="' + escapeHtml(entry.subtype) + '" placeholder="e.g. Pinot Noir"></label>' : '') + '</div>' +
        '<div class="batch-field-row"><label class="batch-field">Price<input data-batch-index="' + index + '" data-batch-field="price" type="number" min="0" step="0.01" value="' + (entry.price === null ? '' : escapeHtml(entry.price)) + '" placeholder="—"></label>' +
        '<label class="batch-field">Rating<input data-batch-index="' + index + '" data-batch-field="rating" type="number" min="0" max="5" step="0.01" value="' + (entry.rating === null ? '' : escapeHtml(entry.rating)) + '" placeholder="—"></label></div>' +
        '<label class="batch-field batch-cellar"><input type="checkbox" data-batch-index="' + index + '" data-batch-field="cellar"' + (entry.cellar ? ' checked' : '') + '> In cellar (untasted)</label>' +
        '<label class="batch-field batch-cellar"><input type="checkbox" data-batch-index="' + index + '" data-batch-field="wantToTry"' + (entry.wantToTry ? ' checked' : '') + '> Want to try</label>' +
        '<div class="batch-field-row">' + ['priceYear','yearBought','yearDrank'].map(function (key) { return '<label class="batch-field">' + ({priceYear:'Price year',yearBought:'Year bought',yearDrank:'Year tasted'}[key]) + '<input type="number" min="1000" max="9999" data-batch-index="' + index + '" data-batch-field="' + key + '" value="' + escapeHtml(entry[key] == null ? '' : entry[key]) + '"></label>'; }).join('') + '</div>' +
        ((entry.tastingSources || []).length ? '<p class="muted small">Online tasting sources: ' + entry.tastingSources.map(function (source) { return '<a href="' + escapeHtml(source.url) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(source.title) + '</a>'; }).join(' · ') + '. Review the notes before accepting.</p>' : '') +
        (state.bottles.some(function (bottle) { return bottle.name.trim().toLowerCase() === entry.name.trim().toLowerCase(); }) ? '<p class="muted small">A bottle with this name is already saved. Accepting will keep both.</p>' : '') +
        '<label class="batch-field">Notes<textarea data-batch-index="' + index + '" data-batch-field="notes" rows="3">' + escapeHtml(entry.notes) + '</textarea></label>' +
        '</article>';
    }).join('');
    var status = byId('batchStatus');
    if (status) {
      var included = state.batch.filter(function (entry) { return !entry.skip; });
      var reviewedCount = included.filter(function (entry) { return entry.reviewed; }).length;
      status.textContent = state.batch.length ? reviewedCount + ' of ' + included.length + ' entries reviewed. ' + (state.batch.length - included.length) + ' skipped.' +
        (reviewedCount === included.length && !batchReviewed() ? ' Correct any invalid price, rating or year to continue.' : '') : '';
    }
    var save = byId('saveBatchBtn');
    if (save) { save.disabled = !batchReviewed(); save.textContent = state.batchDelivery ? 'Accept & save locally' : 'Add reviewed bottles'; }
    byId('batchSource').textContent = state.batchDelivery ? 'From chat · ' + state.batchDelivery.id.slice(0,8) + '. Accepting saves this batch on this device, then deletes its GitHub inbox file.' : '';
    byId('cancelBatchBtn').hidden = !state.batch.length;
    byId('reviewAllBatchBtn').hidden = !state.batch.length;
    byId('parseBatchBtn').disabled = !!state.batchDelivery;
  }

  function updateBatchField(target) {
    if (!target || !target.hasAttribute('data-batch-index')) return false;
    var index = Number(target.getAttribute('data-batch-index'));
    var field = target.getAttribute('data-batch-field');
    var entry = state.batch[index];
    if (!entry || !field) return false;
    entry[field] = ['cellar','wantToTry','skip'].indexOf(field) >= 0 ? target.checked : target.value;
    if (field === 'skip') { renderBatchReview(); return true; }
    if (field === 'category') {
      entry.type = 'Other';
      entry.subtype = '';
      entry.reviewed = false;
      renderBatchReview();
      return true;
    }
    if (['cellar','wantToTry'].indexOf(field) >= 0 && target.checked) {
      var other = field === 'cellar' ? 'wantToTry' : 'cellar';
      entry[other] = false;
      document.querySelector('[data-batch-index="' + index + '"][data-batch-field="' + other + '"]').checked = false;
      entry.rating = null;
      var ratingInput = document.querySelector('[data-batch-index="' + index + '"][data-batch-field="rating"]');
      if (ratingInput) ratingInput.value = '';
    }
    if (entry.reviewed) {
      entry.reviewed = false;
      var card = target.closest('.batch-review-card');
      if (card) {
        card.classList.remove('is-reviewed');
        var reviewButton = card.querySelector('.batch-review-toggle');
        if (reviewButton) reviewButton.textContent = 'Mark reviewed';
      }
    }
    var save = byId('saveBatchBtn');
    if (save) save.disabled = !batchReviewed();
    var status = byId('batchStatus');
    if (status && state.batch.length) {
      var included = state.batch.filter(function (item) { return !item.skip; });
      var reviewedCount = included.filter(function (item) { return item.reviewed; }).length;
      status.textContent = reviewedCount + ' of ' + included.length + ' entries reviewed. ' + (state.batch.length - included.length) + ' skipped.' +
        (reviewedCount === included.length && !batchReviewed() ? ' Correct any invalid price, rating or year to continue.' : '');
    }
    return true;
  }

  function saveBatch() {
    if (!batchReviewed()) { toast('Review every entry before adding bottles'); return; }
    var additions = state.batch.filter(function (entry) { return !entry.skip; }).map(function (entry) {
      return normalizeBottle({
        id: entry.id || uid(),
        category: entry.category,
        type: entry.type,
        subtype: entry.category === 'wine' ? entry.subtype : '',
        name: entry.name.trim(),
        notes: entry.notes.trim(),
        price: numberOrNull(entry.price),
        rating: (entry.cellar || entry.wantToTry) ? null : numberOrNull(entry.rating),
        cellar: entry.cellar,
        wantToTry: entry.wantToTry,
        priceYear: entry.priceYear,
        yearBought: entry.yearBought,
        yearDrank: entry.yearDrank,
        tastingSources: entry.tastingSources || [],
        createdAt: now(),
        updatedAt: now()
      });
    });
    var packet = state.batchDelivery;
    var next, count = additions.length;
    if (packet) {
      try { var result = CellarInboxCore.accept(localStorage, packet, additions); next = result.bottles; count = result.count; autoBackup.capture(); }
      catch (error) { toast('Not saved. ' + error.message + ' GitHub delivery kept.', 6000); return; }
    } else {
      next = loadBottles().concat(additions);
      if (!persistBottles(next)) return;
    }
    state.bottles = next;
    state.category = additions[0].category;
    state.typeFilter = '';
    state.statusFilter = 'all';
    var statusFilter = byId('statusFilter');
    if (statusFilter) statusFilter.value = 'all';
    document.querySelectorAll('.tab').forEach(function (tab) { tab.classList.toggle('active', tab.dataset.cat === state.category); });
    state.batch = [];
    state.batchDelivery = null;
    var input = byId('batchInput');
    if (input) input.value = '';
    renderBatchReview();
    renderList();
    updateCount();
    toast(count + ' bottles added locally');
    if (packet) window.dispatchEvent(new CustomEvent('cellar-delivery-accepted', {detail: {packet: packet, count: count}}));
  }

  function updateWineStyleField(category, type, current) {
    var field = document.querySelector('.wine-subtype-field');
    var select = document.querySelector('select[name="subtype"]');
    if (!field || !select) return;
    if (category !== 'wine') {
      field.classList.add('hidden');
      select.innerHTML = '';
      return;
    }
    var styles = WINE_STYLES[type] || [];
    field.classList.remove('hidden');
    select.innerHTML = '<option value="">Select style</option>' + styles.map(function (style) {
      return '<option value="' + escapeHtml(style) + '">' + escapeHtml(style) + '</option>';
    }).join('');
    if (current && styles.indexOf(current) < 0) {
      select.innerHTML += '<option value="' + escapeHtml(current) + '">' + escapeHtml(current) + '</option>';
    }
    select.value = current || '';
  }

  function updateStars(value) {
    var element = document.querySelector('[data-stars]');
    if (!element) return;
    if (value === '') { element.textContent = '☆☆☆☆☆'; return; }
    var rating = Math.max(0, Math.min(5, Number(value) || 0));
    var rounded = Math.round(rating);
    var stars = '';
    for (var index = 0; index < 5; index += 1) stars += index < rounded ? '★' : '☆';
    element.textContent = stars;
  }

  function openPhotoDb() {
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) { reject(new Error('Photo storage is not available')); return; }
      var request = indexedDB.open(PHOTO_DB, 1);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains(PHOTO_STORE)) db.createObjectStore(PHOTO_STORE);
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(new Error('Could not open photo storage')); };
    });
  }

  function photoDbAction(mode, action) {
    return openPhotoDb().then(function (db) {
      return new Promise(function (resolve, reject) {
        var tx = db.transaction(PHOTO_STORE, mode);
        var store = tx.objectStore(PHOTO_STORE);
        var request;
        try { request = action(store); } catch (error) { try { tx.abort(); } catch (_) {} db.close(); reject(error); return; }
        tx.oncomplete = function () { db.close(); resolve(request ? request.result : undefined); };
        tx.onerror = function () { db.close(); reject(new Error('Could not use photo storage')); };
        tx.onabort = tx.onerror;
      });
    });
  }

  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl || '').split(',');
    var meta = parts[0] || '';
    var binary = atob(parts[1] || '');
    var mime = (meta.match(/data:([^;]+)/) || [])[1] || 'image/jpeg';
    var bytes = new Uint8Array(binary.length);
    for (var index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type: mime });
  }

  function blobToDataUrl(blob) {
    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onload = function () { resolve(reader.result); };
      reader.onerror = function () { reject(new Error('Could not read saved picture')); };
      reader.readAsDataURL(blob);
    });
  }

  function stagePhotos(items) {
    if (!items.length) return Promise.resolve();
    return photoDbAction('readwrite', function (store) {
      items.forEach(function (item) { store.add(dataUrlToBlob(item.image), item.id); });
    });
  }

  function stagePhoto(dataUrl) {
    var photoId = 'photo_' + uid();
    // Never overwrite an image referenced by a saved bottle while its edit is pending.
    return stagePhotos([{ id: photoId, image: dataUrl }]).then(function () { return photoId; });
  }

  function loadPhoto(photoId) {
    if (!photoId) return Promise.resolve('');
    return photoDbAction('readonly', function (store) { return store.get(photoId); }).then(function (blob) {
      return blob ? blobToDataUrl(blob) : '';
    });
  }

  function deletePhoto(photoId) {
    if (!photoId) return Promise.resolve();
    delete thumbCache[photoId];
    return photoDbAction('readwrite', function (store) { return store.delete(photoId); }).catch(function () {});
  }

  // List thumbnails: filled in asynchronously from IndexedDB after each render,
  // and kept in memory so re-renders (search, filter, sort) stay instant.
  // Rendering never waits on a photo — the app stays quick to open.
  var thumbCache = {};

  function hydrateThumb(element) {
    if (element.dataset.hydrated) return;
    element.dataset.hydrated = '1';
    var photoId = element.getAttribute('data-photo-id');
    if (!photoId) return;
    var apply = function (dataUrl) {
      if (!dataUrl || !element.isConnected) return;
      thumbCache[photoId] = dataUrl;
      var image = document.createElement('img');
      image.alt = '';
      image.src = dataUrl;
      element.appendChild(image);
    };
    if (thumbCache[photoId]) { apply(thumbCache[photoId]); return; }
    loadPhoto(photoId).then(apply).catch(function () {});
  }

  function hydrateCardThumbs() {
    document.querySelectorAll('.card-thumb[data-photo-id]').forEach(hydrateThumb);
  }

  function openPhotoViewer(src) {
    if (!src) return;
    var modal = byId('photoViewerModal');
    if (!modal) return;
    var image = modal.querySelector('img');
    if (image) image.src = src;
    openModal('photoViewerModal');
  }

  function setPhotoPreview(dataUrl) {
    state.photoRevision += 1;
    var submit = document.querySelector('#entryForm button[type="submit"]');
    if (submit && !state.savingEntry) submit.disabled = false;
    var preview = byId('photoPreview');
    var remove = byId('removePhotoBtn');
    byId('entryForm').classList.toggle('has-photo', !!dataUrl);
    // Keep photo data out of forms and out of localStorage bottle records.
    // It is saved separately in IndexedDB when the user taps Save.
    state.draftPhoto = dataUrl || '';
    if (dataUrl) state.photoRemoved = false;
    if (!preview) return;
    var image = preview.querySelector('img');
    if (dataUrl) {
      if (image) image.src = dataUrl;
      preview.classList.remove('hidden');
      if (remove) remove.classList.remove('hidden');
    } else {
      if (image) image.removeAttribute('src');
      preview.classList.add('hidden');
      if (remove) remove.classList.add('hidden');
    }
  }

  function entryFingerprint() {
    var form = byId('entryForm');
    return JSON.stringify(Array.from(form.elements).filter(function (el) { return el.name && el.type !== 'file'; }).map(function (el) { return [el.name, el.type === 'checkbox' ? el.checked : el.value]; }));
  }

  function openDetail(id, opener) {
    var bottle = state.bottles.find(function (item) { return item.id === id; });
    if (!bottle) return;
    state.detailId = id;
    var revision = ++state.detailRevision;
    byId('detailName').textContent = bottle.name;
    byId('detailCategory').textContent = CATEGORY_LABELS[bottle.category] + ' · ' + bottle.type + (bottle.subtype ? ' · ' + bottle.subtype : '');
    byId('detailRating').textContent = bottle.wantToTry ? 'Want to try' : bottle.cellar ? 'In cellar · untasted' : bottle.rating === null ? 'Not rated' : displayRating(bottle.rating) + ' / 5';
    var fields = byId('detailFields'); fields.replaceChildren();
    [['Price', bottle.price === null ? null : '$' + bottle.price], ['Price year', bottle.priceYear], ['Bought', bottle.yearBought], ['Tasted', bottle.yearDrank]].forEach(function (pair) {
      if (pair[1] === null || pair[1] === undefined || pair[1] === '') return;
      var term = document.createElement('dt'), value = document.createElement('dd');
      term.textContent = pair[0]; value.textContent = String(pair[1]); fields.append(term, value);
    });
    byId('detailNotes').textContent = bottle.notes || 'No notes yet.';
    var sources = byId('detailSources'); sources.replaceChildren();
    (bottle.tastingSources || []).forEach(function (source) {
      try {
        var url = new URL(source.url);
        if (url.protocol !== 'https:' || url.username || url.password) return;
        var line = document.createElement('p'), link = document.createElement('a');
        link.textContent = source.title; link.href = url.href; link.target = '_blank'; link.rel = 'noopener noreferrer';
        line.append(link); sources.append(line);
      } catch (_) {}
    });
    var photo = byId('detailPhotoBtn'), image = photo.querySelector('img');
    image.alt = 'Photo of ' + bottle.name;
    photo.classList.add('hidden'); image.removeAttribute('src'); byId('bottleDetail').classList.remove('has-photo');
    function showPhoto(data) {
      if (state.detailRevision !== revision || !/^data:image\/(?:png|jpeg|webp|gif);/i.test(data || '')) return;
      image.src = data; photo.classList.remove('hidden'); byId('bottleDetail').classList.add('has-photo');
    }
    if (bottle.photo) showPhoto(bottle.photo);
    else if (bottle.photoId) loadPhoto(bottle.photoId).then(showPhoto).catch(function () { toast('Could not load saved picture'); });
    openModal('detailModal');
    var card = opener || Array.from(document.querySelectorAll('.card')).find(function (item) { return item.dataset.id === id; });
    if (card) modalOpeners.set(byId('detailModal'), card);
    byId('detailModal').querySelector('.sheet').scrollTop = 0;
  }

  function bottleEditVersion(bottle) {
    if (!bottle) return '';
    // Legacy records can acquire default timestamps when normalized. Compare details.
    return JSON.stringify(Object.assign({}, bottle, { createdAt: 0, updatedAt: 0 }));
  }

  function openEntry(id) {
    var form = byId('entryForm');
    if (!form) return;
    window.dispatchEvent(new CustomEvent('cellar-entry-reset'));
    form.reset();
    state.draftPhoto = '';
    state.photoRemoved = false;
    state.entryPhotoChanged = false;
    var bottle = id ? state.bottles.find(function (item) { return item.id === id; }) : null;
    state.editingBottleVersion = bottleEditVersion(bottle);
    var category = bottle ? bottle.category : state.category;
    form.elements.id.value = bottle ? bottle.id : '';
    form.elements.category.value = category;
    populateTypeSelect(form.elements.type, category, bottle ? bottle.type : '');
    updateWineStyleField(category, form.elements.type.value, bottle ? bottle.subtype : '');
    if (bottle) {
      form.elements.name.value = bottle.name;
      form.elements.cellar.checked = bottle.cellar;
      form.elements.wantToTry.checked = bottle.wantToTry;
      form.elements.rating.value = bottle.rating === null ? '' : bottle.rating;
      form.elements.notes.value = bottle.notes;
      form.elements.price.value = bottle.price === null ? '' : bottle.price;
      form.elements.priceYear.value = bottle.priceYear === null ? '' : bottle.priceYear;
      setPhotoPreview(bottle.photo || '');
      if (!bottle.photo && bottle.photoId) {
        var previewRevision = state.photoRevision;
        loadPhoto(bottle.photoId).then(function (dataUrl) {
          if (form.elements.id.value === bottle.id && state.photoRevision === previewRevision && dataUrl) setPhotoPreview(dataUrl);
        }).catch(function () { toast('Could not load saved picture'); });
      }
    } else {
      setPhotoPreview('');
    }
    var title = byId('entryTitle');
    if (title) title.textContent = bottle ? 'Edit Bottle' : 'New ' + CATEGORY_LABELS[category];
    var deleteButton = byId('deleteBtn');
    if (deleteButton) deleteButton.classList.toggle('hidden', !bottle);
    setCellarFormState(!!(bottle && (bottle.cellar || bottle.wantToTry)));
    updateStars(form.elements.rating.value);
    showTastingSources(bottle ? bottle.tastingSources : []);
    state.entryBaseline = entryFingerprint();
    openModal('entryModal');
  }

  function setCellarFormState(isCellar) {
    var ratingField = document.querySelector('.rating-field');
    var rating = document.querySelector('input[name="rating"]');
    if (ratingField) ratingField.style.opacity = isCellar ? '0.5' : '1';
    if (rating) rating.disabled = isCellar;
    if (isCellar) {
      if (rating) rating.value = '';
      updateStars('');
    }
  }

  function saveEntry(event) {
    event.preventDefault();
    var form = event.target;
    if (state.savingEntry) return;
    var name = formValue(form, 'name').trim();
    if (!name) { toast('Enter a bottle name'); form.elements.name.focus(); return; }
    var rating = numberOrNull(formValue(form, 'rating'));
    if (rating !== null && (rating < 0 || rating > 5)) {
      toast('Rating must be between 0 and 5');
      return;
    }
    if (rating !== null) rating = Math.round(rating * 100) / 100;
    var id = formValue(form, 'id');
    var category = formValue(form, 'category') || state.category;
    var collectionBefore, currentBottles;
    try {
      collectionBefore = localStorage.getItem(CellarInboxCore.COLLECTION_KEY);
      currentBottles = CellarInboxCore.readCollection({ getItem: function () { return collectionBefore; } }).bottles.map(normalizeBottle);
    } catch (error) { toast('Could not read the current collection. Restore a backup before saving.'); return; }
    var existing = id ? currentBottles.find(function (item) { return item.id === id; }) : null;
    if (id && bottleEditVersion(existing) !== state.editingBottleVersion &&
        !confirm('This bottle changed or was deleted since you opened it. Replace its current details with this form?')) return;
    var wantToTry = !!(form.elements.wantToTry && form.elements.wantToTry.checked);
    var cellar = !wantToTry && !!(form.elements.cellar && form.elements.cellar.checked);
    var bottle = normalizeBottle({
      id: id || uid(),
      category: category,
      type: formValue(form, 'type'),
      subtype: category === 'wine' ? formValue(form, 'subtype') : '',
      name: name,
      cellar: cellar,
      wantToTry: wantToTry,
      rating: cellar || wantToTry ? null : rating,
      notes: formValue(form, 'notes').trim(),
      tastingSources: (existing ? existing.tastingSources : []).filter(function (item, index, all) { return formValue(form, 'notes').indexOf(item.summary) >= 0 && all.findIndex(function (other) { return other.url === item.url && other.summary === item.summary; }) === index; }),
      photo: '',
      photoId: state.photoRemoved ? '' : (existing ? existing.photoId : ''),
      price: numberOrNull(formValue(form, 'price')),
      priceYear: numberOrNull(formValue(form, 'priceYear')),
      // These dates are no longer editable; retain stored values on any edit.
      yearBought: existing ? existing.yearBought : null,
      yearDrank: existing ? existing.yearDrank : null,
      createdAt: existing ? existing.createdAt : now(),
      updatedAt: now()
    });
    var next = currentBottles.slice();
    var index = next.findIndex(function (item) { return item.id === bottle.id; });
    if (index >= 0) next[index] = bottle; else next.push(bottle);
    var oldPhotoId = existing ? existing.photoId : '';
    var draftPhoto = state.draftPhoto;
    var stagedPhotoId = '';
    var committed = false;
    var submit = form.querySelector('button[type="submit"]');
    state.savingEntry = true;
    if (submit) submit.disabled = true;
    var photoWork = draftPhoto ? stagePhoto(draftPhoto).then(function (photoId) {
      stagedPhotoId = photoId;
      bottle.photoId = photoId;
    }) : Promise.resolve();
    photoWork.then(function () {
      if (localStorage.getItem(CellarInboxCore.COLLECTION_KEY) !== collectionBefore) {
        toast('Collection changed while saving. Your draft is kept. Review and retry.', 6000);
        return stagedPhotoId ? deletePhoto(stagedPhotoId) : undefined;
      }
      if (!persistBottles(next)) return stagedPhotoId ? deletePhoto(stagedPhotoId) : undefined;
      committed = true;
      if (draftPhoto && bottle.photoId) thumbCache[bottle.photoId] = draftPhoto;
      state.bottles = next;
      // A shared legacy photo may still be referenced by a different bottle.
      if (oldPhotoId && oldPhotoId !== bottle.photoId && !next.some(function (item) { return item.photoId === oldPhotoId; })) deletePhoto(oldPhotoId);
      state.draftPhoto = '';
      state.photoRemoved = false;
      renderList();
      updateCount();
      closeModal(byId('entryModal'), true);
      openDetail(bottle.id);
      toast(existing ? 'Updated' : 'Saved');
    }).catch(function (error) {
      console.error(error);
      toast('Picture could not be saved. Try a screenshot or remove the picture.', 4200);
      if (stagedPhotoId && !committed) return deletePhoto(stagedPhotoId);
    }).finally(function () {
      state.savingEntry = false;
      if (submit) submit.disabled = false;
    });
  }

  function deleteEntry() {
    var form = byId('entryForm');
    var id = form ? formValue(form, 'id') : '';
    if (!id || !confirm('Delete this bottle? This cannot be undone.')) return;
    var currentBottles;
    try { currentBottles = CellarInboxCore.readCollection(localStorage).bottles.map(normalizeBottle); }
    catch (error) { toast('Could not read the current collection. Restore a backup before deleting.'); return; }
    var bottle = currentBottles.find(function (item) { return item.id === id; });
    var next = currentBottles.filter(function (item) { return item.id !== id; });
    if (!persistBottles(next)) return;
    if (bottle && bottle.photoId && !next.some(function (item) { return item.photoId === bottle.photoId; })) deletePhoto(bottle.photoId);
    state.bottles = next;
    renderList();
    updateCount();
    closeModal(byId('entryModal'), true);
    closeModal(byId('detailModal'), true);
    toast('Deleted');
  }

  function processPhoto(file) {
    return new Promise(function (resolve, reject) {
      if (!file || String(file.type).indexOf('image/') !== 0) { reject(new Error('Choose an image file')); return; }

      // iPhone camera files can be very large, and localStorage is small.
      // Always make a compact JPEG thumbnail so saving is reliable offline.
      var MAX_EDGE = 560;
      var TARGET_BYTES = 150 * 1024;
      var MIN_EDGE = 260;
      var objectUrl = '';

      function cleanup() {
        if (objectUrl && window.URL && URL.revokeObjectURL) URL.revokeObjectURL(objectUrl);
      }

      function drawToDataUrl(image) {
        var sourceWidth = image.naturalWidth || image.width || 1;
        var sourceHeight = image.naturalHeight || image.height || 1;
        var edge = MAX_EDGE;
        var quality = 0.72;
        var result = '';

        while (edge >= MIN_EDGE) {
          var scale = Math.min(1, edge / Math.max(sourceWidth, sourceHeight));
          var width = Math.max(1, Math.round(sourceWidth * scale));
          var height = Math.max(1, Math.round(sourceHeight * scale));
          var canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          var context = canvas.getContext('2d');
          if (!context) throw new Error('Could not prepare picture');
          context.fillStyle = '#F9F8F6';
          context.fillRect(0, 0, width, height);
          context.drawImage(image, 0, 0, width, height);

          quality = edge === MAX_EDGE ? 0.72 : 0.64;
          while (quality >= 0.46) {
            result = canvas.toDataURL('image/jpeg', quality);
            if (result && result.indexOf('data:image/jpeg') === 0 && result.length <= TARGET_BYTES * 1.37) return result;
            quality -= 0.08;
          }
          edge -= 100;
        }

        if (result && result.indexOf('data:image/jpeg') === 0) return result;
        throw new Error('Could not optimize picture');
      }

      var image = new Image();
      image.onload = function () {
        try {
          var dataUrl = drawToDataUrl(image);
          cleanup();
          resolve(dataUrl);
        } catch (error) {
          cleanup();
          reject(error);
        }
      };
      image.onerror = function () {
        cleanup();
        reject(new Error('Could not open picture. Try a screenshot or another photo.'));
      };

      try {
        if (window.URL && URL.createObjectURL) {
          objectUrl = URL.createObjectURL(file);
          image.src = objectUrl;
        } else {
          var reader = new FileReader();
          reader.onerror = function () { reject(new Error('Could not read picture')); };
          reader.onload = function () { image.src = reader.result; };
          reader.readAsDataURL(file);
        }
      } catch (error) {
        cleanup();
        reject(new Error('Could not read picture'));
      }
    });
  }

  function download(blob, name) {
    var link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = name;
    document.body.appendChild(link);
    link.click();
    setTimeout(function () { URL.revokeObjectURL(link.href); link.remove(); }, 1000);
  }

  function readExportCollection() {
    try {
      var collection = CellarInboxCore.readCollection(localStorage);
      return Object.assign({}, collection, { bottles: collection.bottles.map(normalizeBottle) });
    }
    catch (error) {
      toast('Could not read the current collection. No backup exported. Keep your existing backups. Export Pictures may recover last loaded images.', 6000);
      return null;
    }
  }

  function exportJson() {
    // Pictures ship in their own package (Export Pictures) so this core
    // backup stays small enough to email or AirDrop without trouble.
    var collection = readExportCollection();
    if (!collection) return;
    var bottles = collection.bottles.map(function (bottle) {
      var copy = Object.assign({}, bottle);
      if (copy.photo) { copy.photoId = copy.photoId || copy.id; copy.photo = ''; }
      return copy;
    });
    var corrections;
    try { corrections = window.CellarVoiceMemory ? CellarVoiceMemory.exportData() : undefined; }
    catch (error) { toast(error.message); return; }
    var payload = { app: 'cellar', version: 6, deliveryReceipts: collection.receipts, voiceCorrections: corrections, exportedAt: new Date().toISOString(), photos: 'separate', bottles: bottles, notes: loadNotes() };
    download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'cellar-backup-' + dateStamp() + '.json');
    var hasPhotos = bottles.some(function (bottle) { return bottle.photoId || bottle.photo; });
    toast(hasPhotos ? 'Backup exported. Use Export Pictures for photos.' : 'Backup exported', 3200);
  }

  function exportPhotos() {
    toast('Packing pictures…');
    var bottles, fromLoadedCollection = false;
    try { bottles = CellarInboxCore.readCollection(localStorage).bottles.map(normalizeBottle); }
    catch (error) { bottles = state.bottles; fromLoadedCollection = true; }
    var jobs = bottles.map(function (bottle) {
      // Legacy bottles may still carry the picture inline; everything newer
      // lives in IndexedDB under the bottle's photoId.
      if (bottle.photo) return Promise.resolve({ id: bottle.photoId || bottle.id, dataUrl: bottle.photo });
      if (!bottle.photoId) return Promise.resolve(null);
      return loadPhoto(bottle.photoId).then(function (dataUrl) {
        return { id: bottle.photoId, dataUrl: dataUrl };
      }).catch(function () { return { id: bottle.photoId, dataUrl: '' }; });
    });
    Promise.all(jobs).then(function (items) {
      var photos = {};
      var count = 0, seen = new Set(), missingIds = new Set();
      items.forEach(function (item) {
        if (!item) return;
        if (item.dataUrl) {
          if (!seen.has(item.id)) { photos[item.id] = item.dataUrl; count += 1; seen.add(item.id); }
          missingIds.delete(item.id);
        } else if (!seen.has(item.id)) missingIds.add(item.id);
      });
      var missing = missingIds.size;
      if (!count) {
        toast(fromLoadedCollection ? 'No pictures recovered. Stored collection unreadable; keep your backups.' : missing ? 'Pictures could not be read. Keep your backups and retry Export Pictures.' : 'No pictures to export yet', 6000);
        return;
      }
      var payload = { app: 'cellar', kind: 'photos', version: 1, exportedAt: new Date().toISOString(), photos: photos };
      download(new Blob([JSON.stringify(payload)], { type: 'application/json' }), 'cellar-photos-' + dateStamp() + '.json');
      toast(count + (count === 1 ? ' picture' : ' pictures') + ' exported' +
        (fromLoadedCollection ? ' from last loaded collection. Stored collection unreadable; keep your other backups.' : '') +
        (missing ? '. ' + missing + ' could not be read. Keep your backups and retry Export Pictures.' : ''), fromLoadedCollection || missing ? 6000 : undefined);
    });
  }

  function importPhotos(photos) {
    var ids = Object.keys(photos).filter(function (id) {
      return typeof photos[id] === 'string' && photos[id].indexOf('data:image/') === 0;
    });
    if (!ids.length) { toast('No pictures found in that file'); return; }
    if (!confirm('Import ' + ids.length + (ids.length === 1 ? ' picture' : ' pictures') + '? Existing pictures for the same bottles will be replaced.')) return;
    toast('Restoring pictures…');
    var replacements = new Map(ids.map(function (id) { return [id, photos[id]]; }));
    var currentBottles = null;
    photoDbAction('readwrite', function (store) {
      // Resolve legacy bottle-ID aliases when the transaction starts, using storage.
      // Keep explicit photo-ID recovery usable even if the collection is unreadable.
      try { currentBottles = CellarInboxCore.readCollection(localStorage).bottles.map(normalizeBottle); } catch (_) {}
      (currentBottles || []).forEach(function (bottle) {
        if (ids.indexOf(bottle.id) >= 0 && bottle.photoId && ids.indexOf(bottle.photoId) < 0) replacements.set(bottle.photoId, photos[bottle.id]);
      });
      replacements.forEach(function (image, id) { store.put(dataUrlToBlob(image), id); });
    }).then(function () {
      replacements.forEach(function (_, id) { delete thumbCache[id]; });
      if (currentBottles) { state.bottles = currentBottles; updateCount(); }
      renderList();
      toast('Imported ' + ids.length + (ids.length === 1 ? ' picture' : ' pictures') +
        (currentBottles ? '' : '. Collection unreadable; legacy bottle links were not updated.'), currentBottles ? undefined : 6000);
    }).catch(function (error) {
      console.error(error);
      toast('Some pictures could not be saved. Try again with more free space.', 4200);
    });
  }

  function importNamedPhotos(pack) {
    var before, raw, collection, plan, staged = [], stagedWritten = false, committed = false;
    function summary(added) {
      var skipped = plan.filter(function (entry) { return entry.reason !== 'ready'; });
      return 'Photos added: ' + added + '. Skipped: ' + skipped.length + '. Existing photos kept.' +
        (skipped.length ? '\n\nSkipped identities:\n' + skipped.map(function (entry) { return entry.item.category + ' · ' + entry.item.name + ' — ' + entry.reason; }).join('\n') : '');
    }
    try {
      before = localStorage.getItem(CellarInboxCore.COLLECTION_KEY);
      raw = JSON.parse(before || '[]');
      collection = CellarInboxCore.readCollection({ getItem: function () { return before; } });
      plan = CellarNamedPhotos.plan(pack, collection.bottles);
    } catch (error) { alert('Photo pack not imported: ' + error.message); return; }
    var ready = plan.filter(function (entry) { return entry.reason === 'ready'; });
    if (!ready.length) { alert(summary(0)); return; }
    if (!confirm('Attach ' + ready.length + ' photos to exact category/name matches? ' + (plan.length - ready.length) + ' will be skipped. Existing photos and all other bottle fields stay unchanged.')) return;
    toast('Checking photo pack…');
    Promise.all(ready.map(function (entry) {
      return new Promise(function (resolve, reject) {
        var image = new Image();
        image.onload = function () { image.naturalWidth && image.naturalHeight && image.naturalWidth * image.naturalHeight <= 20000000 ? resolve() : reject(Error('Unsupported image dimensions.')); };
        image.onerror = function () { reject(Error('A photo could not be decoded.')); };
        image.src = entry.item.image;
      });
    })).then(function () {
      staged = ready.map(function (entry) { return { id: 'photo_' + uid(), image: entry.item.image }; });
      return stagePhotos(staged);
    }).then(function () {
      stagedWritten = true;
      if (localStorage.getItem(CellarInboxCore.COLLECTION_KEY) !== before) throw Error('Collection changed. Retry this file.');
      var replacements = new Map(ready.map(function (entry, index) { return [entry.index, staged[index].id]; }));
      var bottles = collection.bottles.map(function (bottle, index) { return replacements.has(index) ? Object.assign({}, bottle, { photoId: replacements.get(index) }) : bottle; });
      // Preserve raw bottle fields and any collection envelope metadata verbatim.
      var next = Array.isArray(raw) ? bottles : Object.assign({}, raw, { bottles: bottles });
      localStorage.setItem(CellarInboxCore.COLLECTION_KEY, JSON.stringify(next));
      committed = true;
      staged = [];
      state.bottles = bottles.map(normalizeBottle);
      // Committed photos must never be rolled back by a later UI error.
      autoBackup.capture(); renderList(); updateCount();
      toast('Photos added: ' + ready.length + '. Existing photos kept.', 6000);
      alert(summary(ready.length));
    }).catch(function (error) {
      if (committed) { alert('Photos imported. Refresh to review the collection.'); return; }
      Promise.all((stagedWritten ? staged : []).map(function (item) { return deletePhoto(item.id); })).then(function () {
        alert('Photo pack not imported: ' + error.message + ' Existing entries and photos were not replaced.');
      });
    });
  }

  function importJson(file) {
    var reader = new FileReader();
    reader.onerror = function () { toast('Could not read backup'); };
    reader.onload = function () {
      try {
        var parsed = JSON.parse(reader.result);
        if (parsed && parsed.kind === 'named-photos') { importNamedPhotos(parsed); return; }
        // A pictures package restores photos only; bottle backups are handled below.
        if (parsed && !Array.isArray(parsed) && parsed.kind === 'photos' && parsed.photos && typeof parsed.photos === 'object') {
          importPhotos(parsed.photos);
          return;
        }
        var incoming = Array.isArray(parsed) ? parsed : parsed.bottles;
        if (!Array.isArray(incoming)) throw new Error('Invalid backup');
        var restoredReceipts = (parsed.deliveryReceipts || []).map(CellarInboxCore.validateReceipt);
        var collectionBefore = localStorage.getItem(CellarInboxCore.COLLECTION_KEY);
        // Merge the validated storage snapshot, not a possibly stale tab's view.
        // Read errors must abort; loadBottles intentionally hides errors on startup.
        var currentBottles = CellarInboxCore.readCollection({ getItem: function () { return collectionBefore; } }).bottles.map(normalizeBottle);
        var notesBefore = loadNotes(), notesRevisionBefore = notesRevision;
        var correctionKey = window.CellarVoiceMemory && CellarVoiceMemory.key;
        var correctionsBefore = correctionKey ? localStorage.getItem(correctionKey) : null;
        var voicePlan = parsed.voiceCorrections && window.CellarVoiceMemory ? CellarVoiceMemory.mergePlan(parsed.voiceCorrections) : null;
        if (!confirm('Import ' + incoming.length + ' bottles? Existing entries with the same ID will be replaced.')) return;
        var byIdMap = {};
        currentBottles.forEach(function (bottle) { byIdMap[bottle.id] = bottle; });
        var photoCopies = [], oldPhotoIds = [];
        incoming.map(normalizeBottle).forEach(function (bottle) {
          if (bottle.photo) {
            if (byIdMap[bottle.id] && byIdMap[bottle.id].photoId) oldPhotoIds.push(byIdMap[bottle.id].photoId);
            bottle.photoId = 'photo_' + uid();
            photoCopies.push({ id: bottle.photoId, image: bottle.photo });
            bottle.photo = '';
          }
          byIdMap[bottle.id] = bottle;
        });
        var photosStaged = false, committed = false;
        stagePhotos(photoCopies).then(function () {
          photosStaged = true;
          var next = Object.keys(byIdMap).map(function (id) { return byIdMap[id]; });
          if (localStorage.getItem(CellarInboxCore.COLLECTION_KEY) !== collectionBefore) {
            toast('Collection changed during import. Nothing imported. Retry this file.', 6000);
            return Promise.all(photoCopies.map(function (item) { return deletePhoto(item.id); }));
          }
          if (!persistBottles(next, restoredReceipts)) return Promise.all(photoCopies.map(function (item) { return deletePhoto(item.id); }));
          committed = true;
          state.bottles = next;
          oldPhotoIds.concat(photoCopies.map(function (item) { return item.id; })).forEach(function (id) {
            if (!next.some(function (bottle) { return bottle.photoId === id; })) deletePhoto(id);
          });
          var warnings = [];
          if (parsed && typeof parsed.notes === 'string' && (notesRevision !== notesRevisionBefore || loadNotes() !== notesBefore)) warnings.push('Newer notes kept. Backup notes not restored.');
          else if (parsed && typeof parsed.notes === 'string') {
            var notesResult = saveNotes(parsed.notes);
            if (notesResult.saved) adoptRestoredNotes(parsed.notes);
            if (!notesResult.saved) warnings.push('Notes not restored. Free storage and import again.');
            else if (!notesResult.timeSaved) warnings.push('Notes restored, but saved time was not updated.');
          }
          if (voicePlan && localStorage.getItem(correctionKey) !== correctionsBefore) warnings.push('Newer corrections kept. Backup corrections not restored.');
          else if (voicePlan) { try { CellarVoiceMemory.write(voicePlan); } catch (error) { warnings.push('Corrections not restored: ' + error.message); } }
          renderList();
          updateCount();
          toast('Imported ' + incoming.length + ' bottles' + (warnings.length ? '. ' + warnings.join(' ') : ''), warnings.length ? 6000 : undefined);
        }).catch(function (error) {
          console.error(error);
          toast(committed ? 'Bottles imported. Refresh to review the collection.' : 'Pictures could not be saved. No bottles were imported.');
          if (photosStaged && !committed) return Promise.all(photoCopies.map(function (item) { return deletePhoto(item.id); }));
        });
      } catch (error) {
        console.error(error);
        toast('That backup file is not valid');
      }
    };
    reader.readAsText(file);
  }

  function loadExcelLibrary() {
    if (window.XLSX) return Promise.resolve(window.XLSX);
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-xlsx-loader]');
      if (existing) {
        existing.addEventListener('load', function () { resolve(window.XLSX); });
        existing.addEventListener('error', reject);
        return;
      }
      var script = document.createElement('script');
      script.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      script.dataset.xlsxLoader = 'true';
      script.onload = function () { resolve(window.XLSX); };
      script.onerror = reject;
      document.head.appendChild(script);
    });
  }

  function exportExcel() {
    var libraryReady = false;
    toast('Preparing spreadsheet…');
    loadExcelLibrary().then(function (XLSX) {
      if (!XLSX) throw new Error('Excel library unavailable');
      libraryReady = true;
      var collection = readExportCollection();
      if (!collection) return;
      var workbook = XLSX.utils.book_new();
      ['wine', 'sake', 'liquor'].forEach(function (category) {
        var rows = collection.bottles.filter(function (bottle) { return bottle.category === category; }).map(function (bottle) {
          return {
            Name: bottle.name,
            Type: bottle.type,
            'Wine Style': category === 'wine' ? bottle.subtype : '',
            Status: bottle.wantToTry ? 'Want to try' : bottle.cellar ? 'In cellar' : 'Tasted',
            Rating: bottle.cellar || bottle.wantToTry ? '' : (bottle.rating === null ? '' : bottle.rating),
            'Tasting Note': bottle.notes,
            Picture: (bottle.photo || bottle.photoId) ? 'Export Pictures separately' : '',
            Price: bottle.price === null ? '' : bottle.price,
            'Price Year': bottle.priceYear === null ? '' : bottle.priceYear,
            'Year Bought': bottle.yearBought === null ? '' : bottle.yearBought,
            'Year Drank': bottle.yearDrank === null ? '' : bottle.yearDrank
          };
        });
        if (!rows.length) rows.push({ Name: '', Type: '', 'Wine Style': '', Status: '', Rating: '' });
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), CATEGORY_LABELS[category]);
      });
      var notes = loadNotes();
      if (notes) XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(notes.split('\n').map(function (line) { return { Notes: line }; })), 'Notes');
      var output = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
      download(new Blob([output], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), 'cellar-' + dateStamp() + '.xlsx');
      toast('Spreadsheet exported');
    }).catch(function (error) {
      console.error(error);
      toast(libraryReady ? 'Spreadsheet could not be exported. Your data is unchanged. Use JSON backup or try again.' : 'Excel export needs an internet connection once', 6000);
    });
  }

  function loadNotes() {
    try { return localStorage.getItem(NOTES_KEY) || ''; } catch (error) { return ''; }
  }
  function adoptRestoredNotes(value) {
    clearTimeout(notesTimer);
    notesRevision += 1;
    var area = byId('notesArea');
    if (area) area.value = value;
  }
  function saveNotes(value) {
    try { localStorage.setItem(NOTES_KEY, value || ''); }
    catch (error) { toast('Could not save notes'); return { saved: false, timeSaved: false }; }
    var timeSaved = true;
    try { localStorage.setItem(NOTES_SAVED_AT_KEY, String(now())); updateNotesTime(); }
    catch (error) { timeSaved = false; }
    // A timestamp failure must not conceal a successful notes write or skip its backup.
    autoBackup.capture();
    if (!timeSaved) toast('Notes saved. Saved time could not be updated.');
    return { saved: true, timeSaved: timeSaved };
  }
  function updateNotesTime() {
    var element = byId('notesSavedAt');
    if (!element) return;
    var saved = numberOrNull(localStorage.getItem(NOTES_SAVED_AT_KEY));
    element.textContent = saved ? new Date(saved).toLocaleString() : 'automatically';
  }
  function openNotes() {
    var area = byId('notesArea');
    if (area) area.value = loadNotes();
    updateNotesTime();
    openModal('notesModal');
  }

  function forceUpdate() {
    if (!confirm('Install the latest app version? Your locally stored bottles, pictures and notes will not be removed.')) return;
    var button = byId('updateBtn');
    if (button) { button.disabled = true; button.textContent = 'Updating…'; }
    var work = Promise.resolve();
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
      var scope = new URL('./', location.href).href;
      work = navigator.serviceWorker.getRegistration(scope).then(function (registration) {
        // getRegistration may return an ancestor scope. Never operate on another app.
        if (!registration || registration.scope !== scope) throw new Error('Wine service worker is not ready.');
        return registration.update().then(function () {
          var worker = registration.installing || registration.waiting;
          if (!worker || worker.state === 'activated') return;
          return new Promise(function (resolve, reject) {
            var timer = setTimeout(function () { finish(new Error('Update installation timed out.')); }, 30000);
            function finish(error) {
              clearTimeout(timer);
              worker.removeEventListener('statechange', changed);
              if (error) reject(error); else resolve();
            }
            function changed() {
              if (worker.state === 'activated') finish();
              else if (worker.state === 'redundant') finish(new Error('Update installation failed.'));
              else if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' });
            }
            worker.addEventListener('statechange', changed);
            changed();
          });
        });
      });
    }
    // The worker replaces its shell only after a successful install. Keeping the
    // current registration/cache preserves offline access when the check fails.
    work.then(function () {
      localStorage.setItem(LAST_UPDATED_KEY, String(now()));
      var separator = location.href.indexOf('?') >= 0 ? '&' : '?';
      location.replace(location.href.split('#')[0] + separator + '_v=' + now().toString(36));
    }).catch(function (error) {
      console.error(error);
      toast('Update failed. Check your connection.');
      if (button) { button.disabled = false; button.textContent = 'Update from GitHub'; }
    });
  }

  function handleClick(event) {
    var tab = event.target.closest('.tab');
    if (tab) {
      document.querySelectorAll('.tab').forEach(function (item) { item.classList.remove('active'); });
      tab.classList.add('active');
      state.category = tab.dataset.cat;
      state.typeFilter = '';
      renderList();
      return;
    }
    var close = event.target.closest('[data-close]');
    if (close) { closeModal(close.closest('.modal')); return; }
    var preview = event.target.closest('#photoPreview');
    if (preview) {
      var previewImage = preview.querySelector('img');
      if (previewImage && previewImage.src) { openPhotoViewer(previewImage.src); return; }
    }
    var card = event.target.closest('.card');
    if (card) { openDetail(card.dataset.id, card); return; }
    var button = event.target.closest('button');
    if (!button) return;
    if (button.id === 'detailEditBtn') { openEntry(state.detailId); modalOpeners.set(byId('entryModal'), button); }
    else if (button.id === 'detailPhotoBtn') openPhotoViewer(button.querySelector('img').src);
    else if (button.id === 'entryCancelBtn') closeModal(byId('entryModal'));
    else if (button.id === 'addBtn') openEntry(null);
    else if (button.id === 'settingsBtn') {
      updateCount();
      if (!state.batch.length) byId('batchCategory').value = state.category;
      openModal('settingsModal');
    }
    else if (button.id === 'notesBtn') openNotes();
    else if (button.id === 'deleteBtn') deleteEntry();
    else if (button.id === 'removePhotoBtn') { state.photoRemoved = true; state.entryPhotoChanged = true; setPhotoPreview(''); toast('Picture removed'); }
    else if (button.id === 'exportJsonBtn') exportJson();
    else if (button.id === 'exportPhotosBtn') exportPhotos();
    else if (button.id === 'exportXlsxBtn') exportExcel();
    else if (button.id === 'updateBtn') forceUpdate();
    else if (button.id === 'parseBatchBtn') {
      if (state.batchDelivery) return;
      state.batch = parseBatchText(byId('batchInput').value, byId('batchCategory').value);
      renderBatchReview();
      toast(state.batch.length ? state.batch.length + ' entries ready to review' : 'No entries found');
    } else if (button.id === 'saveBatchBtn') saveBatch();
    else if (button.id === 'reviewAllBatchBtn') { state.batch.forEach(function (item) { item.reviewed = true; }); renderBatchReview(); }
    else if (button.id === 'cancelBatchBtn') { state.batch = []; state.batchDelivery = null; renderBatchReview(); toast('Review closed. No bottles saved or deliveries deleted.'); }
    else if (button.hasAttribute('data-batch-review')) {
      var batchIndex = Number(button.getAttribute('data-batch-review'));
      if (state.batch[batchIndex]) state.batch[batchIndex].reviewed = !state.batch[batchIndex].reviewed;
      renderBatchReview();
    }
  }

  function handleChange(event) {
    var target = event.target;
    if (updateBatchField(target)) return;
    if (target.id === 'typeFilter') { state.typeFilter = target.value; renderList(); }
    else if (target.id === 'statusFilter') { state.statusFilter = target.value; renderList(); }
    else if (target.id === 'sortBy') { state.sortBy = target.value; renderList(); }
    else if (target.name === 'type') {
      var form = byId('entryForm');
      if (form) updateWineStyleField(formValue(form, 'category'), target.value, '');
    } else if (target.name === 'cellar' || target.name === 'wantToTry') {
      var entryForm = byId('entryForm');
      if (target.checked) entryForm.elements[target.name === 'cellar' ? 'wantToTry' : 'cellar'].checked = false;
      setCellarFormState(entryForm.elements.cellar.checked || entryForm.elements.wantToTry.checked);
    }
    else if (target.id === 'importInput') {
      if (target.files && target.files[0]) importJson(target.files[0]);
      target.value = '';
    } else if ((target.id === 'photoInput' || target.id === 'photoLibraryInput') && target.files && target.files[0]) {
      var submit = document.querySelector('#entryForm button[type="submit"]');
      state.entryPhotoChanged = true;
      var requestRevision = ++state.photoRevision;
      if (submit) submit.disabled = true;
      toast('Optimizing picture…');
      processPhoto(target.files[0]).then(function (dataUrl) {
        if (state.photoRevision !== requestRevision) return;
        setPhotoPreview(dataUrl);
        requestRevision = state.photoRevision;
        toast('Picture added');
      }).catch(function (error) {
        if (state.photoRevision !== requestRevision) return;
        console.error(error);
        toast(error.message || 'Could not add picture');
      }).then(function () {
        if (state.photoRevision !== requestRevision) return;
        if (submit && !state.savingEntry) submit.disabled = false;
        target.value = '';
      });
    }
  }

  function handleInput(event) {
    var target = event.target;
    if (updateBatchField(target)) return;
    if (target.id === 'searchInput') { state.search = target.value; renderList(); }
    else if (target.name === 'rating') updateStars(target.value);
    else if (target.id === 'notesArea') {
      notesRevision += 1;
      clearTimeout(notesTimer);
      var revision = notesRevision;
      notesTimer = setTimeout(function () { if (revision === notesRevision) saveNotes(target.value); }, 400);
    }
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').then(function (registration) {
        registration.update().catch(function () {});
      }).catch(function (error) { console.warn('Service worker unavailable', error); });
    });
  }

  function showTastingSources(sources) {
    var box = byId('tasting-saved-sources');
    if (!box) return;
    box.replaceChildren();
    (sources || []).forEach(function (item) {
      var line = document.createElement('p');
      var link = document.createElement('a');
      link.textContent = 'Notes source: ' + item.title;
      link.href = item.url; link.target = '_blank'; link.rel = 'noopener noreferrer';
      line.appendChild(link); box.appendChild(line);
    });
  }

  window.CellarBatchApp = {
    openDelivery: function (packet, payload) {
      var checked = CellarInboxCore.validatePayload(payload);
      if (checked.id !== packet.id) throw new Error('Delivery ID mismatch.');
      if (state.batch.length && !confirm('Replace the current unsaved batch review?')) return false;
      state.batchDelivery = packet;
      state.batch = checked.bottles.map(function (bottle) { return Object.assign({}, bottle, {reviewed:false}); });
      renderBatchReview();
      return true;
    }
  };

  // Follow the visible viewport when browser chrome or an on-screen keyboard
  // reduces it. Reflow existing controls; never rebuild a draft on resize.
  function syncVisibleViewport() {
    var viewport = window.visualViewport;
    if (!viewport || viewport.scale !== 1) return; // Keep pinch zoom under browser control.
    document.documentElement.style.setProperty('--visible-height', viewport.height + 'px');
    document.documentElement.style.setProperty('--visible-top', viewport.offsetTop + 'px');
  }

  function init() {
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', syncVisibleViewport);
      window.visualViewport.addEventListener('scroll', syncVisibleViewport);
      syncVisibleViewport();
    }
    state.bottles = loadBottles();
    document.addEventListener('click', handleClick);
    document.addEventListener('change', handleChange);
    document.addEventListener('input', handleInput);
    var entryForm = byId('entryForm');
    if (entryForm) entryForm.addEventListener('submit', saveEntry);
    document.addEventListener('focusin', function (event) {
      if (document.querySelector('dialog[open]')) return;
      var modal = topModal();
      if (modal && !modal.contains(event.target)) focusModal(modal);
    });
    document.addEventListener('keydown', function (event) {
      if (document.querySelector('dialog[open]')) return;
      var modal = topModal();
      if (event.key === 'Escape' && modal) { event.preventDefault(); closeModal(modal); return; }
      if (event.key === 'Tab' && modal) {
        var items = modalFocusables(modal), first = items[0], last = items[items.length - 1];
        if (!first) { event.preventDefault(); focusModal(modal); return; }
        if (items.indexOf(event.target) < 0) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return; }
        if (event.shiftKey && (event.target === first || !modal.contains(event.target))) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && (event.target === last || !modal.contains(event.target))) { event.preventDefault(); first.focus(); }
      }
      if ((event.key === 'Enter' || event.key === ' ') && event.target.classList && event.target.classList.contains('card')) {
        event.preventDefault(); openDetail(event.target.dataset.id, event.target);
      }
    });
    document.addEventListener('focusout', function (event) {
      if (event.target && event.target.id === 'notesArea') saveNotes(event.target.value);
    });
    var version = byId('appVersion');
    if (version) version.textContent = APP_VERSION;
    var refreshed = byId('lastUpdated');
    var refreshedAt = numberOrNull(localStorage.getItem(LAST_UPDATED_KEY));
    if (refreshed) refreshed.textContent = refreshedAt ? new Date(refreshedAt).toLocaleString() : 'Never';
    populateTypeFilter();
    renderList();
    updateCount();
    registerServiceWorker();
  }

  window.addEventListener('error', function (event) {
    console.error('Cellar error', event.error || event.message);
    toast('Cellar hit an error. Refresh or use Update from GitHub.', 4200);
  });

  // Async failures (IndexedDB, photo work) must never fail silently.
  window.addEventListener('unhandledrejection', function (event) {
    console.error('Cellar promise error', event.reason);
    toast('Cellar hit an error. Refresh or use Update from GitHub.', 4200);
  });

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
}());

