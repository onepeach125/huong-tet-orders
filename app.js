(function () {
  const STORAGE_KEY = 'huong_tet_app_v1';
  const CLOUD_CFG_KEY = 'huong_tet_cloud_cfg_v1';
  const CLIENT_ID = 'dev-' + Math.random().toString(36).slice(2, 10);

  // State
  let state = loadState();
  let recipeMode = 'pending'; // 'pending' | 'all' | 'custom'
  let recipeFilterDate = '';

  // Supabase Realtime Sync State
  let sbClient = null;
  let sbChannel = null;
  let cloudCfg = loadCloudConfig();
  let pushTimer = null;
  let isApplyingRemote = false;

  function loadCloudConfig() {
    const fileCfg = window.HUONG_TET_CONFIG || {};
    try {
      const raw = localStorage.getItem(CLOUD_CFG_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && (saved.SUPABASE_URL || saved.SUPABASE_ANON_KEY)) {
          return {
            SUPABASE_URL: (saved.SUPABASE_URL || '').trim(),
            SUPABASE_ANON_KEY: (saved.SUPABASE_ANON_KEY || '').trim(),
            STORE_ID: (saved.STORE_ID || fileCfg.STORE_ID || 'tet-2027').trim()
          };
        }
      }
    } catch (e) {}
    return {
      SUPABASE_URL: (fileCfg.SUPABASE_URL || '').trim(),
      SUPABASE_ANON_KEY: (fileCfg.SUPABASE_ANON_KEY || '').trim(),
      STORE_ID: (fileCfg.STORE_ID || 'tet-2027').trim()
    };
  }

  function setCloudUI(mode, text, detail) {
    const dot = document.getElementById('cloud-dot');
    const label = document.getElementById('cloud-status-text');
    const box = document.getElementById('cloud-modal-status');
    if (dot) {
      dot.className = 'cloud-dot' + (mode ? ' ' + mode : '');
    }
    if (label) label.textContent = text;
    if (box && detail) box.textContent = detail;
  }

  async function pushToCloud(forceToast) {
    if (!sbClient || isApplyingRemote) return;
    setCloudUI('syncing', 'Cloud: Đang lưu...', 'Trạng thái: Đang đồng bộ lên Supabase...');
    try {
      const payload = {
        ...state,
        _meta: { writer: CLIENT_ID, updatedAt: new Date().toISOString() }
      };
      const { error } = await sbClient
        .from('huong_tet_store')
        .upsert({ id: cloudCfg.STORE_ID || 'tet-2027', data: payload, updated_at: new Date().toISOString() });
      if (error) throw error;
      const t = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      setCloudUI('online', 'Cloud: Đã đồng bộ', `Trạng thái: Đã kết nối Realtime · Lưu lúc ${t}`);
      if (forceToast) showToast('Đã đẩy dữ liệu lên Supabase!');
    } catch (err) {
      console.error('Supabase push error:', err);
      setCloudUI('error', 'Cloud: Lỗi lưu', 'Lỗi đồng bộ: ' + (err.message || err));
      if (forceToast) showToast('Lỗi đẩy Cloud: ' + (err.message || 'kiểm tra URL/Key'));
    }
  }

  async function pullFromCloud(initPushIfEmpty, forceToast) {
    if (!sbClient) return;
    setCloudUI('syncing', 'Cloud: Đang tải...', 'Trạng thái: Đang tải dữ liệu từ Supabase...');
    try {
      const { data, error } = await sbClient
        .from('huong_tet_store')
        .select('data, updated_at')
        .eq('id', cloudCfg.STORE_ID || 'tet-2027')
        .maybeSingle();
      if (error) throw error;

      if (data && data.data && Array.isArray(data.data.orders)) {
        isApplyingRemote = true;
        const remote = data.data;
        delete remote._meta;
        state = remote;
        try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
        renderAll();
        isApplyingRemote = false;
        const t = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        setCloudUI('online', 'Cloud: Đã đồng bộ', `Trạng thái: Đã kết nối Realtime · Tải lúc ${t}`);
        if (forceToast) showToast('Đã tải dữ liệu mới nhất từ Cloud!');
      } else if (initPushIfEmpty) {
        await pushToCloud(false);
      } else {
        setCloudUI('online', 'Cloud: Trống', 'Trạng thái: Đã kết nối · Kho Cloud chưa có dữ liệu.');
      }
    } catch (err) {
      console.error('Supabase pull error:', err);
      setCloudUI('error', 'Cloud: Lỗi kết nối', 'Lỗi kết nối Supabase: ' + (err.message || err));
      if (forceToast) showToast('Không kết nối được Supabase!');
    }
  }

  function disconnectCloud() {
    if (sbChannel && sbClient) {
      try { sbClient.removeChannel(sbChannel); } catch (e) {}
    }
    sbChannel = null;
    sbClient = null;
  }

  async function initCloudSync() {
    disconnectCloud();
    if (!cloudCfg.SUPABASE_URL || !cloudCfg.SUPABASE_ANON_KEY) {
      setCloudUI('', 'Cloud: Offline', 'Trạng thái: Chưa kết nối (đang lưu cục bộ trên máy này)');
      return;
    }
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
      setCloudUI('error', 'Cloud: Không có mạng', 'Không tải được thư viện Supabase (kiểm tra kết nối internet).');
      return;
    }
    try {
      sbClient = window.supabase.createClient(cloudCfg.SUPABASE_URL, cloudCfg.SUPABASE_ANON_KEY);
      await pullFromCloud(true, false);

      const storeId = cloudCfg.STORE_ID || 'tet-2027';
      sbChannel = sbClient
        .channel('huong-tet-' + storeId)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'huong_tet_store', filter: `id=eq.${storeId}` },
          (payload) => {
            const row = payload.new;
            if (!row || !row.data || !Array.isArray(row.data.orders)) return;
            if (row.data._meta && row.data._meta.writer === CLIENT_ID) return;
            isApplyingRemote = true;
            const incoming = deepClone(row.data);
            delete incoming._meta;
            state = incoming;
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch (e) {}
            renderAll();
            isApplyingRemote = false;
            const t = new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            setCloudUI('online', 'Cloud: Đã đồng bộ', `Trạng thái: Đã kết nối Realtime · Cập nhật từ máy khác lúc ${t}`);
            showToast('☁️ Đã cập nhật dữ liệu mới từ máy khác');
          }
        )
        .subscribe();
    } catch (err) {
      console.error('Supabase init error:', err);
      setCloudUI('error', 'Cloud: Lỗi cấu hình', 'Lỗi khởi tạo Supabase: ' + (err.message || err));
    }
  }

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return prefix + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.orders) && Array.isArray(parsed.priceList) && Array.isArray(parsed.recipes)) {
          return parsed;
        }
      }
    } catch (e) {
      console.warn('Could not load saved state:', e);
    }
    return deepClone(window.HUONG_TET_DEFAULTS);
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('Could not save state:', e);
    }
    if (sbClient && !isApplyingRemote) {
      clearTimeout(pushTimer);
      pushTimer = setTimeout(() => pushToCloud(false), 450);
    }
  }

  // Formatters
  function fmtMoney(num) {
    if (num === null || num === undefined || num === '' || isNaN(num)) return '';
    return Number(num).toLocaleString('vi-VN') + ' đ';
  }

  function fmtNum(num, maxDecimals = 1) {
    if (num === null || num === undefined || isNaN(num)) return '0';
    const rounded = Math.round(num * Math.pow(10, maxDecimals)) / Math.pow(10, maxDecimals);
    return rounded.toLocaleString('vi-VN', { maximumFractionDigits: maxDecimals });
  }

  function fmtWeightKg(grams) {
    if (!grams) return '0 kg';
    const kg = grams / 1000;
    return fmtNum(kg, 2) + ' kg';
  }

  function fmtDateVN(isoDate) {
    if (!isoDate) return '';
    const parts = isoDate.split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  // Business logic helpers
  function findProduct(name) {
    if (!name) return null;
    return state.priceList.find(p => p.name.trim().toLowerCase() === name.trim().toLowerCase()) || null;
  }

  function computeOrderMoney(order) {
    if (order.customMoney !== null && order.customMoney !== undefined && order.customMoney !== '') {
      return Number(order.customMoney) || 0;
    }
    const prod = findProduct(order.product);
    if (!prod) return 0;
    const qty = Number(order.qty) > 0 ? Number(order.qty) : 1;
    if (prod.type === 'set') {
      return (Number(prod.unitPrice) || 0) * qty;
    }
    const w = Number(order.weight) || 0;
    if (!w) return 0;
    if (prod.prices && prod.prices[w] !== undefined && prod.prices[w] !== '') {
      return (Number(prod.prices[w]) || 0) * qty;
    }
    // Proportional fallback if custom weight entered
    const p500 = Number(prod.prices?.[500]) || 0;
    if (p500 > 0) {
      return Math.round((p500 / 500) * w) * qty;
    }
    return 0;
  }

  function computeOrderTotalWeight(order) {
    const w = Number(order.weight) || 0;
    if (!w) return 0;
    const qty = Number(order.qty) > 0 ? Number(order.qty) : 1;
    return w * qty;
  }

  function computeStatus(isoDate) {
    if (!isoDate) return { label: '', cls: '' };
    const [y, m, d] = isoDate.split('-').map(Number);
    const target = new Date(y, m - 1, d);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const diffDays = Math.round((target - today) / 86400000);
    if (diffDays === 0) return { label: 'Giao trong ngày', cls: 'status-today' };
    if (diffDays === 1) return { label: 'Chuẩn bị gấp', cls: 'status-urgent' };
    if (diffDays < 0) return { label: 'Đã qua ngày', cls: 'status-past' };
    return { label: 'Đợi làm', cls: 'status-wait' };
  }

  // ==================== KPI & GLOBAL RENDER ====================
  function renderKPIs() {
    let totalRev = 0;
    let paidRev = 0;
    let totalWeight = 0;
    let pendingWeight = 0;
    let urgentCount = 0;
    let doneCount = 0;

    for (const o of state.orders) {
      const m = computeOrderMoney(o);
      const w = computeOrderTotalWeight(o);
      totalRev += m;
      if (o.paid) paidRev += m;
      totalWeight += w;
      if (o.done) {
        doneCount++;
      } else {
        pendingWeight += w;
        const st = computeStatus(o.pickupDate).label;
        if (st === 'Giao trong ngày' || st === 'Chuẩn bị gấp') urgentCount++;
      }
    }

    const totalExp = state.expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const profit = totalRev - totalExp;

    document.getElementById('kpi-revenue').textContent = fmtMoney(totalRev);
    document.getElementById('kpi-paid-sub').textContent = `Đã thu: ${fmtMoney(paidRev)}`;
    document.getElementById('kpi-weight').textContent = fmtWeightKg(totalWeight);
    document.getElementById('kpi-pending-weight').textContent = `Chưa làm: ${fmtWeightKg(pendingWeight)}`;
    document.getElementById('kpi-urgent').textContent = `${urgentCount} đơn`;
    document.getElementById('kpi-done-sub').textContent = `Hoàn thành: ${doneCount} / ${state.orders.length}`;
    document.getElementById('kpi-profit').textContent = fmtMoney(profit);
    document.getElementById('kpi-expense-sub').textContent = `Tổng chi: ${fmtMoney(totalExp)}`;
    document.getElementById('badge-orders').textContent = state.orders.length;
  }

  function populateProductFilter() {
    const sel = document.getElementById('filter-product');
    const prev = sel.value;
    const names = Array.from(new Set([
      ...state.priceList.map(p => p.name),
      ...state.orders.map(o => o.product).filter(Boolean)
    ]));
    sel.innerHTML = '<option value="">Tất cả món</option>' +
      names.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
    sel.value = names.includes(prev) ? prev : '';
  }

  // ==================== TAB 1: ORDERS SHEET ====================
  function getFilteredOrders() {
    const q = document.getElementById('filter-search').value.trim().toLowerCase();
    const prod = document.getElementById('filter-product').value;
    const stFilter = document.getElementById('filter-status').value;
    const dateFilter = document.getElementById('filter-date').value;

    return state.orders.filter(o => {
      if (prod && o.product !== prod) return false;
      if (dateFilter && o.pickupDate !== dateFilter) return false;
      if (stFilter) {
        if (stFilter === 'pending' && o.done) return false;
        else if (stFilter === 'done' && !o.done) return false;
        else if (stFilter === 'unpaid' && o.paid) return false;
        else if (!['pending', 'done', 'unpaid'].includes(stFilter)) {
          if (computeStatus(o.pickupDate).label !== stFilter) return false;
        }
      }
      if (q) {
        const hay = `${o.customer} ${o.product} ${o.phone} ${o.note}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderOrders() {
    populateProductFilter();
    const tbody = document.getElementById('orders-tbody');
    const rows = getFilteredOrders();

    const productOptions = state.priceList.map(p => p.name);

    let sumWeight = 0;
    let sumQty = 0;
    let sumMoney = 0;

    tbody.innerHTML = rows.map((o, idx) => {
      const money = computeOrderMoney(o);
      const totalW = computeOrderTotalWeight(o);
      const st = computeStatus(o.pickupDate);
      const prodObj = findProduct(o.product);
      const isSet = prodObj && prodObj.type === 'set';

      sumWeight += totalW;
      sumQty += Number(o.qty) || 0;
      sumMoney += money;

      const prodListHtml = [
        '<option value="">-- Chọn món --</option>',
        ...productOptions.map(name => `<option value="${escapeHtml(name)}" ${o.product === name ? 'selected' : ''}>${escapeHtml(name)}</option>`),
        (o.product && !productOptions.includes(o.product))
          ? `<option value="${escapeHtml(o.product)}" selected>${escapeHtml(o.product)}</option>`
          : ''
      ].join('');

      const moneyDisplay = o.customMoney !== null && o.customMoney !== undefined && o.customMoney !== ''
        ? Number(o.customMoney)
        : (money || '');

      return `
        <tr data-id="${o.id}" class="${o.done ? 'row-done' : ''}">
          <td class="col-idx">${idx + 1}</td>
          <td class="col-check">
            <div class="cell-check-wrap">
              <input type="checkbox" class="cell-checkbox" data-field="done" ${o.done ? 'checked' : ''} />
            </div>
          </td>
          <td>
            <input type="text" class="cell-input" data-field="customer" value="${escapeHtml(o.customer)}" placeholder="Tên khách..." />
          </td>
          <td>
            <select class="cell-select" data-field="product">${prodListHtml}</select>
          </td>
          <td>
            <input type="number" step="50" min="0" list="weight-presets" class="cell-input cell-num" data-field="weight" value="${escapeHtml(o.weight)}" placeholder="${isSet ? '—' : '250/500...'}" />
          </td>
          <td>
            <input type="number" step="1" min="0" class="cell-input cell-num" data-field="qty" value="${escapeHtml(o.qty)}" placeholder="${isSet ? '1' : ''}" />
          </td>
          <td>
            <input type="date" class="cell-input" data-field="pickupDate" value="${escapeHtml(o.pickupDate)}" />
          </td>
          <td class="${o.paid ? 'is-paid' : ''}">
            <div class="money-cell-wrap">
              <button type="button" class="paid-dot ${o.paid ? 'active' : ''}" data-action="toggle-paid" title="${o.paid ? 'Đã thanh toán (nhấn để bỏ)' : 'Đánh dấu đã thanh toán'}">✓</button>
              <input type="number" step="1000" class="cell-input cell-num" data-field="customMoney" value="${moneyDisplay}" placeholder="Tự tính" title="${o.customMoney !== null && o.customMoney !== '' ? 'Giá nhập tay (xóa trống để tự tính lại)' : 'Tự tính từ Bảng giá'}" />
            </div>
          </td>
          <td class="status-cell">
            ${st.label ? `<span class="status-pill ${st.cls}">${st.label}</span>` : ''}
          </td>
          <td>
            <input type="text" class="cell-input" data-field="phone" value="${escapeHtml(o.phone)}" placeholder="SĐT / Zalo..." />
          </td>
          <td>
            <input type="text" class="cell-input" data-field="note" value="${escapeHtml(o.note)}" placeholder="Ghi chú..." />
          </td>
          <td class="col-actions">
            <button type="button" class="icon-btn" data-action="delete-order" title="Xóa dòng này">✕</button>
          </td>
        </tr>
      `;
    }).join('');

    // Ensure datalist exists
    if (!document.getElementById('weight-presets')) {
      const dl = document.createElement('datalist');
      dl.id = 'weight-presets';
      dl.innerHTML = '<option value="250"></option><option value="500"></option><option value="1000"></option>';
      document.body.appendChild(dl);
    }

    document.getElementById('foot-total-weight').textContent = `${fmtNum(sumWeight, 0)} g (${fmtWeightKg(sumWeight)})`;
    document.getElementById('foot-total-qty').textContent = sumQty ? fmtNum(sumQty, 0) : '';
    document.getElementById('foot-total-money').textContent = fmtMoney(sumMoney);
    document.getElementById('foot-row-count').textContent = `${rows.length} đơn hiển thị`;

    renderKPIs();
  }

  function addOrderRow() {
    const newOrder = {
      id: uid('ord'),
      done: false,
      paid: false,
      customer: '',
      product: 'Bánh Dứa',
      weight: 500,
      qty: '',
      pickupDate: todayISO(),
      customMoney: null,
      phone: '',
      note: ''
    };
    state.orders.push(newOrder);
    saveState();
    renderOrders();
    // Focus newly added customer input
    const row = document.querySelector(`#orders-tbody tr[data-id="${newOrder.id}"] input[data-field="customer"]`);
    if (row) {
      row.focus();
      row.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }

  // Event delegation for Orders Table
  document.getElementById('orders-tbody').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-id]');
    if (!tr) return;
    const order = state.orders.find(o => o.id === tr.dataset.id);
    if (!order) return;
    const field = e.target.dataset.field;
    if (!field) return;

    if (field === 'done') {
      order.done = e.target.checked;
    } else if (field === 'product') {
      order.product = e.target.value;
      const prod = findProduct(order.product);
      if (prod && prod.type === 'set') {
        order.weight = '';
        if (!order.qty) order.qty = 1;
      } else if (prod && prod.type === 'weight') {
        if (!order.weight) order.weight = 500;
        order.qty = '';
      }
      order.customMoney = null;
    } else if (field === 'weight') {
      order.weight = e.target.value === '' ? '' : Number(e.target.value);
      order.customMoney = null;
    } else if (field === 'qty') {
      order.qty = e.target.value === '' ? '' : Number(e.target.value);
      order.customMoney = null;
    } else if (field === 'customMoney') {
      order.customMoney = e.target.value === '' ? null : Number(e.target.value);
    } else {
      order[field] = e.target.value;
    }

    saveState();
    renderOrders();
  });

  document.getElementById('orders-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const tr = btn.closest('tr[data-id]');
    if (!tr) return;
    const id = tr.dataset.id;

    if (btn.dataset.action === 'toggle-paid') {
      const order = state.orders.find(o => o.id === id);
      if (order) {
        order.paid = !order.paid;
        saveState();
        renderOrders();
      }
    } else if (btn.dataset.action === 'delete-order') {
      state.orders = state.orders.filter(o => o.id !== id);
      saveState();
      renderOrders();
      showToast('Đã xóa dòng đơn hàng');
    }
  });

  // ==================== TAB 2: RECIPES & CALCULATOR ====================
  function getOrderWeightByProduct(mode, filterDate) {
    const map = {};
    for (const o of state.orders) {
      if (mode === 'pending' && o.done) continue;
      if (filterDate && o.pickupDate !== filterDate) continue;
      const w = computeOrderTotalWeight(o);
      if (!w || !o.product) continue;
      const key = o.product.trim().toLowerCase();
      map[key] = (map[key] || 0) + w;
    }
    return map;
  }

  function renderRecipes() {
    const container = document.getElementById('recipe-cards');
    const dateWrap = document.getElementById('recipe-date-wrap');
    dateWrap.style.display = recipeMode === 'custom' ? 'none' : 'inline-flex';

    const orderWeights = getOrderWeightByProduct(recipeMode, recipeFilterDate);
    const shoppingMap = new Map();

    container.innerHTML = state.recipes.map(rec => {
      const key = (rec.productName || '').trim().toLowerCase();
      const targetWeight = recipeMode === 'custom'
        ? (Number(rec.customBatchWeight) || 0)
        : (orderWeights[key] || 0);
      const baseW = Number(rec.baseWeight) || 1;
      const ratio = targetWeight / baseW;

      // Aggregate shopping list
      if (targetWeight > 0) {
        for (const ing of rec.ingredients) {
          const scaled = (Number(ing.amount) || 0) * ratio;
          if (scaled <= 0 || !ing.name.trim()) continue;
          const unit = (ing.unit || 'g').trim().toLowerCase();
          const aggKey = `${ing.name.trim().toLowerCase()}__${unit}`;
          if (!shoppingMap.has(aggKey)) {
            shoppingMap.set(aggKey, {
              name: ing.name.trim(),
              unit: ing.unit || 'g',
              total: 0,
              sources: new Set()
            });
          }
          const entry = shoppingMap.get(aggKey);
          entry.total += scaled;
          entry.sources.add(rec.productName || 'Món khác');
        }
      }

      const ingRows = rec.ingredients.map(ing => {
        const scaled = (Number(ing.amount) || 0) * ratio;
        return `
          <tr data-ing-id="${ing.id}">
            <td><input type="text" class="ing-input" data-ing-field="name" value="${escapeHtml(ing.name)}" placeholder="Tên nguyên liệu" /></td>
            <td style="width:82px"><input type="number" step="any" class="ing-input cell-num" data-ing-field="amount" value="${escapeHtml(ing.amount)}" /></td>
            <td style="width:62px"><input type="text" class="ing-input" data-ing-field="unit" value="${escapeHtml(ing.unit)}" placeholder="g" /></td>
            <td class="ing-scaled">${fmtNum(scaled, 1)} ${escapeHtml(ing.unit)}</td>
            <td style="width:32px;text-align:center"><button type="button" class="icon-btn" data-action="del-ing" title="Xóa nguyên liệu">✕</button></td>
          </tr>
        `;
      }).join('');

      const targetLabel = recipeMode === 'custom'
        ? 'Mẻ muốn làm (g)'
        : (recipeMode === 'pending' ? 'Tổng đơn CHƯA DONE (g)' : 'Tổng TẤT CẢ đơn (g)');

      return `
        <div class="recipe-card" data-recipe-id="${rec.id}">
          <div class="recipe-card-header">
            <div style="flex:1">
              <input type="text" class="recipe-title-input" data-rec-field="productName" value="${escapeHtml(rec.productName)}" placeholder="Tên món (khớp tên ở bảng Đơn Tết)" />
              <input type="text" class="recipe-sub-input" data-rec-field="subtitle" value="${escapeHtml(rec.subtitle || '')}" placeholder="Mô tả / ghi chú công thức..." />
            </div>
            <button type="button" class="icon-btn" data-action="del-recipe" title="Xóa công thức món này">🗑</button>
          </div>
          <div class="recipe-scale-bar">
            <div class="scale-field">
              <label>1 Công thức gốc (g)</label>
              <input type="number" step="10" min="1" data-rec-field="baseWeight" value="${escapeHtml(rec.baseWeight)}" />
            </div>
            <div class="scale-field">
              <label>${targetLabel}</label>
              <input type="number" step="50" min="0" data-rec-field="customBatchWeight" value="${targetWeight}" ${recipeMode !== 'custom' ? 'readonly' : ''} />
            </div>
            <div class="scale-ratio-badge" title="Hệ số nhân từ công thức gốc">× ${fmtNum(ratio, 2)}</div>
          </div>
          <table class="ing-table">
            <thead>
              <tr>
                <th>Nguyên liệu</th>
                <th class="text-right">CT gốc</th>
                <th>ĐV</th>
                <th class="text-right">Cần dùng</th>
                <th></th>
              </tr>
            </thead>
            <tbody>${ingRows}</tbody>
          </table>
          <div class="recipe-card-footer">
            <button type="button" class="btn btn-ghost btn-sm" data-action="add-ing">+ Thêm nguyên liệu</button>
            <span class="hint-text">Tỉ lệ: ${fmtNum(targetWeight, 0)}g / ${fmtNum(baseW, 0)}g</span>
          </div>
        </div>
      `;
    }).join('');

    // Render Shopping List
    const shopTbody = document.getElementById('shopping-tbody');
    const modeDesc = recipeMode === 'pending'
      ? `Theo đơn CHƯA DONE${recipeFilterDate ? ' · ngày ' + fmtDateVN(recipeFilterDate) : ''}`
      : (recipeMode === 'all'
        ? `Theo TẤT CẢ đơn${recipeFilterDate ? ' · ngày ' + fmtDateVN(recipeFilterDate) : ''}`
        : 'Theo khối lượng mẻ tự nhập ở từng món');
    document.getElementById('shopping-subtitle').textContent = modeDesc;

    const items = Array.from(shoppingMap.values()).sort((a, b) => b.total - a.total);
    if (!items.length) {
      shopTbody.innerHTML = '<tr><td colspan="3" class="text-center" style="padding:20px;color:#8A7F76">Chưa có định lượng cần làm cho bộ lọc này.</td></tr>';
    } else {
      shopTbody.innerHTML = items.map(it => {
        const kgHint = (it.unit.toLowerCase() === 'g' && it.total >= 1000)
          ? `<div class="hint-text">(${fmtNum(it.total / 1000, 2)} kg)</div>`
          : '';
        const tags = Array.from(it.sources).map(s => `<span class="tag-chip">${escapeHtml(s)}</span>`).join('');
        return `
          <tr>
            <td><strong>${escapeHtml(it.name)}</strong></td>
            <td class="text-right"><strong>${fmtNum(it.total, 1)} ${escapeHtml(it.unit)}</strong>${kgHint}</td>
            <td>${tags}</td>
          </tr>
        `;
      }).join('');
    }
  }

  document.getElementById('recipe-cards').addEventListener('change', (e) => {
    const card = e.target.closest('.recipe-card[data-recipe-id]');
    if (!card) return;
    const rec = state.recipes.find(r => r.id === card.dataset.recipeId);
    if (!rec) return;

    if (e.target.dataset.recField) {
      const f = e.target.dataset.recField;
      if (f === 'baseWeight' || f === 'customBatchWeight') {
        rec[f] = Math.max(0, Number(e.target.value) || 0);
      } else {
        rec[f] = e.target.value;
      }
      saveState();
      renderRecipes();
    } else if (e.target.dataset.ingField) {
      const tr = e.target.closest('tr[data-ing-id]');
      if (!tr) return;
      const ing = rec.ingredients.find(i => i.id === tr.dataset.ingId);
      if (!ing) return;
      const f = e.target.dataset.ingField;
      ing[f] = f === 'amount' ? (Number(e.target.value) || 0) : e.target.value;
      saveState();
      renderRecipes();
    }
  });

  document.getElementById('recipe-cards').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const card = btn.closest('.recipe-card[data-recipe-id]');
    if (!card) return;
    const rec = state.recipes.find(r => r.id === card.dataset.recipeId);
    if (!rec) return;

    if (btn.dataset.action === 'add-ing') {
      rec.ingredients.push({ id: uid('ing'), name: '', amount: 0, unit: 'g' });
      saveState();
      renderRecipes();
    } else if (btn.dataset.action === 'del-ing') {
      const tr = btn.closest('tr[data-ing-id]');
      if (tr) {
        rec.ingredients = rec.ingredients.filter(i => i.id !== tr.dataset.ingId);
        saveState();
        renderRecipes();
      }
    } else if (btn.dataset.action === 'del-recipe') {
      if (confirm(`Xóa công thức "${rec.productName}"?`)) {
        state.recipes = state.recipes.filter(r => r.id !== rec.id);
        saveState();
        renderRecipes();
        showToast('Đã xóa công thức');
      }
    }
  });

  // ==================== TAB 3: SUMMARY & PACKAGING ====================
  function renderSummary() {
    const scope = document.getElementById('summary-scope').value;
    const filtered = state.orders.filter(o => {
      if (scope === 'pending') return !o.done;
      if (scope === 'done') return o.done;
      return true;
    });

    const map = new Map();
    for (const p of state.priceList) {
      map.set(p.name, { name: p.name, w250: 0, w500: 0, w1000: 0, qty: 0, totalWeight: 0, revenue: 0 });
    }

    for (const o of filtered) {
      if (!o.product) continue;
      if (!map.has(o.product)) {
        map.set(o.product, { name: o.product, w250: 0, w500: 0, w1000: 0, qty: 0, totalWeight: 0, revenue: 0 });
      }
      const row = map.get(o.product);
      const w = Number(o.weight) || 0;
      const q = Number(o.qty) || 0;
      const mult = q > 0 ? q : 1;
      if (w === 250) row.w250 += 250 * mult;
      else if (w === 500) row.w500 += 500 * mult;
      else if (w === 1000) row.w1000 += 1000 * mult;
      row.totalWeight += w * mult;
      if (!w && q > 0) row.qty += q;
      row.revenue += computeOrderMoney(o);
    }

    let tot250 = 0, tot500 = 0, tot1000 = 0, totQty = 0, totW = 0, totRev = 0;
    const tbody = document.getElementById('summary-tbody');
    tbody.innerHTML = Array.from(map.values()).map(r => {
      tot250 += r.w250;
      tot500 += r.w500;
      tot1000 += r.w1000;
      totQty += r.qty;
      totW += r.totalWeight;
      totRev += r.revenue;
      return `
        <tr>
          <td><strong>${escapeHtml(r.name)}</strong></td>
          <td class="text-right">${r.w250 ? fmtNum(r.w250, 0) : '—'}</td>
          <td class="text-right">${r.w500 ? fmtNum(r.w500, 0) : '—'}</td>
          <td class="text-right">${r.w1000 ? fmtNum(r.w1000, 0) : '—'}</td>
          <td class="text-right">${r.qty ? fmtNum(r.qty, 0) : '—'}</td>
          <td class="text-right"><strong>${r.totalWeight ? fmtNum(r.totalWeight, 0) + ' g' : '—'}</strong></td>
          <td class="text-right">${fmtMoney(r.revenue)}</td>
        </tr>
      `;
    }).join('');

    document.getElementById('summary-tfoot').innerHTML = `
      <tr>
        <td>TỔNG CỘNG</td>
        <td class="text-right">${fmtNum(tot250, 0)}</td>
        <td class="text-right">${fmtNum(tot500, 0)}</td>
        <td class="text-right">${fmtNum(tot1000, 0)}</td>
        <td class="text-right">${totQty ? fmtNum(totQty, 0) : '—'}</td>
        <td class="text-right">${fmtNum(totW, 0)} g (${fmtWeightKg(totW)})</td>
        <td class="text-right">${fmtMoney(totRev)}</td>
      </tr>
    `;

    // Packaging table
    const pkgTbody = document.getElementById('packaging-tbody');
    pkgTbody.innerHTML = state.packaging.map(pkg => {
      let grpWeight = 0;
      for (const prodName of pkg.products) {
        const r = map.get(prodName);
        if (r) grpWeight += r.totalWeight;
      }
      const needed = Math.ceil((grpWeight / 500) * (Number(pkg.per500g) || 0));
      const diff = (Number(pkg.inStock) || 0) - needed;
      return `
        <tr data-pkg-id="${pkg.id}">
          <td><strong>${escapeHtml(pkg.name)}</strong></td>
          <td>${pkg.products.map(p => `<span class="tag-chip">${escapeHtml(p)}</span>`).join('')}</td>
          <td style="width:100px"><input type="number" step="1" class="ing-input cell-num" data-pkg-field="per500g" value="${pkg.per500g}" /></td>
          <td class="text-right"><strong>${fmtNum(needed, 0)}</strong> ${escapeHtml(pkg.unit)}</td>
          <td style="width:100px"><input type="number" step="10" class="ing-input cell-num" data-pkg-field="inStock" value="${pkg.inStock}" /></td>
          <td class="text-right ${diff >= 0 ? 'diff-ok' : 'diff-short'}">${diff >= 0 ? 'Dư ' + fmtNum(diff, 0) : 'Thiếu ' + fmtNum(Math.abs(diff), 0)}</td>
        </tr>
      `;
    }).join('');

    // Schedule by pickup date
    const byDate = new Map();
    for (const o of filtered) {
      const d = o.pickupDate || 'Chưa có ngày';
      if (!byDate.has(d)) byDate.set(d, { orders: 0, items: new Map() });
      const bucket = byDate.get(d);
      bucket.orders++;
      const prod = o.product || 'Chưa chọn món';
      const w = computeOrderTotalWeight(o);
      const q = Number(o.qty) || 0;
      const cur = bucket.items.get(prod) || { weight: 0, qty: 0 };
      cur.weight += w;
      if (!w && q) cur.qty += q;
      bucket.items.set(prod, cur);
    }

    const sortedDates = Array.from(byDate.keys()).sort();
    const schedGrid = document.getElementById('schedule-grid');
    if (!sortedDates.length) {
      schedGrid.innerHTML = '<div class="hint-text">Chưa có đơn hàng nào.</div>';
    } else {
      schedGrid.innerHTML = sortedDates.map(d => {
        const b = byDate.get(d);
        const st = d === 'Chưa có ngày' ? { label: '—', cls: 'status-past' } : computeStatus(d);
        const lis = Array.from(b.items.entries()).map(([prod, val]) => {
          const right = val.weight ? `${fmtNum(val.weight, 0)} g` : `${val.qty} set`;
          return `<li><span>${escapeHtml(prod)}</span><strong>${right}</strong></li>`;
        }).join('');
        return `
          <div class="schedule-day">
            <div class="schedule-day-head">
              <span class="schedule-date">${d === 'Chưa có ngày' ? d : fmtDateVN(d)}</span>
              <span class="status-pill ${st.cls}">${st.label}</span>
            </div>
            <ul class="schedule-list">${lis}</ul>
          </div>
        `;
      }).join('');
    }
  }

  document.getElementById('packaging-tbody').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-pkg-id]');
    if (!tr) return;
    const pkg = state.packaging.find(p => p.id === tr.dataset.pkgId);
    if (!pkg) return;
    const f = e.target.dataset.pkgField;
    if (f) {
      pkg[f] = Number(e.target.value) || 0;
      saveState();
      renderSummary();
    }
  });

  // ==================== TAB 4: PRICE LIST ====================
  function renderPrices() {
    const tbody = document.getElementById('price-tbody');
    tbody.innerHTML = state.priceList.map(p => {
      const isSet = p.type === 'set';
      return `
        <tr data-prod-id="${p.id}">
          <td><input type="text" class="ing-input" data-p-field="name" value="${escapeHtml(p.name)}" /></td>
          <td><input type="text" class="ing-input" data-p-field="note" value="${escapeHtml(p.note || '')}" /></td>
          <td><span class="tag-chip">${isSet ? 'Theo Set (SL)' : 'Theo Gram'}</span></td>
          <td>${isSet ? '<div class="text-right hint-text">—</div>' : `<input type="number" step="5000" class="ing-input cell-num" data-p-field="p250" value="${p.prices?.[250] ?? ''}" />`}</td>
          <td>${isSet ? '<div class="text-right hint-text">—</div>' : `<input type="number" step="5000" class="ing-input cell-num" data-p-field="p500" value="${p.prices?.[500] ?? ''}" />`}</td>
          <td>${isSet ? '<div class="text-right hint-text">—</div>' : `<input type="number" step="5000" class="ing-input cell-num" data-p-field="p1000" value="${p.prices?.[1000] ?? ''}" />`}</td>
          <td>${!isSet ? '<div class="text-right hint-text">—</div>' : `<input type="number" step="5000" class="ing-input cell-num" data-p-field="unitPrice" value="${p.unitPrice ?? ''}" />`}</td>
          <td class="text-center"><button type="button" class="icon-btn" data-action="del-prod" title="Xóa sản phẩm">✕</button></td>
        </tr>
      `;
    }).join('');
  }

  document.getElementById('price-tbody').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-prod-id]');
    if (!tr) return;
    const p = state.priceList.find(x => x.id === tr.dataset.prodId);
    if (!p) return;
    const f = e.target.dataset.pField;
    if (!f) return;

    if (f === 'name') {
      const oldName = p.name;
      p.name = e.target.value;
      // Keep existing orders synced with renamed product
      state.orders.forEach(o => { if (o.product === oldName) o.product = p.name; });
    } else if (f === 'note') {
      p.note = e.target.value;
    } else if (f === 'unitPrice') {
      p.unitPrice = Number(e.target.value) || 0;
    } else if (f === 'p250' || f === 'p500' || f === 'p1000') {
      const w = Number(f.slice(1));
      if (!p.prices) p.prices = {};
      p.prices[w] = Number(e.target.value) || 0;
    }

    saveState();
    renderOrders();
    showToast('Đã cập nhật bảng giá');
  });

  document.getElementById('price-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="del-prod"]');
    if (!btn) return;
    const tr = btn.closest('tr[data-prod-id]');
    if (!tr) return;
    state.priceList = state.priceList.filter(p => p.id !== tr.dataset.prodId);
    saveState();
    renderPrices();
    renderOrders();
    showToast('Đã xóa sản phẩm khỏi bảng giá');
  });

  // ==================== TAB 5: EXPENSES ====================
  function renderExpenses() {
    const tbody = document.getElementById('expense-tbody');
    let total = 0;
    tbody.innerHTML = state.expenses.map((ex, idx) => {
      total += Number(ex.amount) || 0;
      return `
        <tr data-exp-id="${ex.id}">
          <td class="col-idx">${idx + 1}</td>
          <td><input type="date" class="cell-input" data-e-field="date" value="${escapeHtml(ex.date)}" /></td>
          <td><input type="text" class="cell-input" data-e-field="vendor" value="${escapeHtml(ex.vendor)}" placeholder="VD: Minh Châu, Hạnh Phát..." /></td>
          <td><input type="number" step="1000" class="cell-input cell-num" data-e-field="amount" value="${escapeHtml(ex.amount)}" /></td>
          <td><input type="text" class="cell-input" data-e-field="note" value="${escapeHtml(ex.note || '')}" placeholder="Ghi chú khoản chi..." /></td>
          <td class="col-actions"><button type="button" class="icon-btn" data-action="del-exp">✕</button></td>
        </tr>
      `;
    }).join('');
    document.getElementById('foot-total-expense').textContent = fmtMoney(total);
    renderKPIs();
  }

  document.getElementById('expense-tbody').addEventListener('change', (e) => {
    const tr = e.target.closest('tr[data-exp-id]');
    if (!tr) return;
    const ex = state.expenses.find(x => x.id === tr.dataset.expId);
    if (!ex) return;
    const f = e.target.dataset.eField;
    if (!f) return;
    ex[f] = f === 'amount' ? (Number(e.target.value) || 0) : e.target.value;
    saveState();
    renderExpenses();
  });

  document.getElementById('expense-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="del-exp"]');
    if (!btn) return;
    const tr = btn.closest('tr[data-exp-id]');
    if (!tr) return;
    state.expenses = state.expenses.filter(x => x.id !== tr.dataset.expId);
    saveState();
    renderExpenses();
    showToast('Đã xóa khoản chi');
  });

  // ==================== EXPORT / BACKUP / RESTORE ====================
  function exportOrdersCSV() {
    const headers = ['DONE', 'ĐÃ THU', 'KHÁCH HÀNG', 'ĐẶT', 'KHỐI LƯỢNG (g)', 'SL', 'NGÀY LẤY', 'TIỀN (đ)', 'TRẠNG THÁI', 'SĐT', 'GHI CHÚ'];
    const lines = [headers.join(',')];
    for (const o of state.orders) {
      const vals = [
        o.done ? 'TRUE' : 'FALSE',
        o.paid ? 'ĐÃ THU' : '',
        o.customer || '',
        o.product || '',
        o.weight || '',
        o.qty || '',
        fmtDateVN(o.pickupDate),
        computeOrderMoney(o),
        computeStatus(o.pickupDate).label,
        o.phone || '',
        o.note || ''
      ].map(v => `"${String(v).replace(/"/g, '""')}"`);
      lines.push(vals.join(','));
    }
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Don_Tet_Huong_Tet_${todayISO()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã xuất file CSV đơn Tết!');
  }

  function backupJSON() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Huong_Tet_Backup_${todayISO()}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Đã sao lưu toàn bộ dữ liệu (.json)');
  }

  function restoreJSON(file) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(reader.result);
        if (!Array.isArray(parsed.orders) || !Array.isArray(parsed.recipes)) {
          throw new Error('File không đúng định dạng');
        }
        state = parsed;
        saveState();
        renderAll();
        showToast('Đã khôi phục dữ liệu thành công!');
      } catch (err) {
        alert('Không đọc được file JSON: ' + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ==================== NAVIGATION & CONTROLS ====================
  function renderAll() {
    renderOrders();
    renderRecipes();
    renderSummary();
    renderPrices();
    renderExpenses();
  }

  document.querySelectorAll('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      btn.classList.add('active');
      const target = btn.dataset.tab;
      document.getElementById('tab-' + target).classList.add('active');
      if (target === 'recipes') renderRecipes();
      if (target === 'summary') renderSummary();
      if (target === 'prices') renderPrices();
      if (target === 'expenses') renderExpenses();
    });
  });

  document.getElementById('btn-add-order').addEventListener('click', addOrderRow);
  document.getElementById('filter-search').addEventListener('input', renderOrders);
  document.getElementById('filter-product').addEventListener('change', renderOrders);
  document.getElementById('filter-status').addEventListener('change', renderOrders);
  document.getElementById('filter-date').addEventListener('change', renderOrders);
  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-product').value = '';
    document.getElementById('filter-status').value = '';
    document.getElementById('filter-date').value = '';
    renderOrders();
  });

  document.getElementById('btn-clear-all-orders').addEventListener('click', () => {
    if (confirm('Xóa toàn bộ các dòng trong bảng Đơn Tết để nhập mới từ đầu? (Bảng giá và Công thức vẫn giữ nguyên)')) {
      state.orders = [];
      saveState();
      renderAll();
      showToast('Đã dọn trống bảng Đơn Tết');
    }
  });

  document.querySelectorAll('#recipe-source-mode .seg-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('#recipe-source-mode .seg-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      recipeMode = btn.dataset.mode;
      renderRecipes();
    });
  });

  document.getElementById('recipe-filter-date').addEventListener('change', (e) => {
    recipeFilterDate = e.target.value;
    renderRecipes();
  });

  document.getElementById('btn-clear-recipe-date').addEventListener('click', () => {
    recipeFilterDate = '';
    document.getElementById('recipe-filter-date').value = '';
    renderRecipes();
  });

  document.getElementById('btn-add-recipe').addEventListener('click', () => {
    state.recipes.push({
      id: uid('rec'),
      productName: 'Món mới',
      subtitle: 'Mô tả công thức',
      baseWeight: 500,
      customBatchWeight: 1000,
      ingredients: [
        { id: uid('ing'), name: 'Bơ', amount: 100, unit: 'g' }
      ]
    });
    saveState();
    renderRecipes();
    showToast('Đã thêm thẻ công thức mới');
  });

  document.getElementById('btn-print-shopping').addEventListener('click', () => window.print());
  document.getElementById('summary-scope').addEventListener('change', renderSummary);

  document.getElementById('btn-add-product-weight').addEventListener('click', () => {
    state.priceList.push({
      id: uid('prod'),
      name: 'Bánh mới',
      note: '',
      type: 'weight',
      prices: { 250: 120000, 500: 230000, 1000: 450000 }
    });
    saveState();
    renderPrices();
    renderOrders();
    showToast('Đã thêm món theo gram');
  });

  document.getElementById('btn-add-product-set').addEventListener('click', () => {
    state.priceList.push({
      id: uid('set'),
      name: 'Set quà mới',
      note: 'Hộp quà Tết',
      type: 'set',
      unitPrice: 350000
    });
    saveState();
    renderPrices();
    renderOrders();
    showToast('Đã thêm Set quà mới');
  });

  document.getElementById('btn-add-expense').addEventListener('click', () => {
    state.expenses.push({
      id: uid('exp'),
      date: todayISO(),
      vendor: '',
      amount: 0,
      note: ''
    });
    saveState();
    renderExpenses();
  });

  document.getElementById('btn-export-csv').addEventListener('click', exportOrdersCSV);
  document.getElementById('btn-backup').addEventListener('click', backupJSON);
  document.getElementById('input-restore').addEventListener('change', (e) => {
    if (e.target.files && e.target.files[0]) {
      restoreJSON(e.target.files[0]);
      e.target.value = '';
    }
  });

  // Cloud Modal controls
  const cloudModal = document.getElementById('cloud-modal');
  function openCloudModal() {
    document.getElementById('cfg-supabase-url').value = cloudCfg.SUPABASE_URL || '';
    document.getElementById('cfg-supabase-key').value = cloudCfg.SUPABASE_ANON_KEY || '';
    document.getElementById('cfg-store-id').value = cloudCfg.STORE_ID || 'tet-2027';
    cloudModal.classList.add('open');
    cloudModal.setAttribute('aria-hidden', 'false');
  }
  function closeCloudModal() {
    cloudModal.classList.remove('open');
    cloudModal.setAttribute('aria-hidden', 'true');
  }

  document.getElementById('btn-cloud-sync').addEventListener('click', openCloudModal);
  document.getElementById('btn-close-cloud').addEventListener('click', closeCloudModal);
  cloudModal.addEventListener('click', (e) => {
    if (e.target === cloudModal) closeCloudModal();
  });

  document.getElementById('btn-cloud-save').addEventListener('click', async () => {
    cloudCfg = {
      SUPABASE_URL: document.getElementById('cfg-supabase-url').value.trim(),
      SUPABASE_ANON_KEY: document.getElementById('cfg-supabase-key').value.trim(),
      STORE_ID: document.getElementById('cfg-store-id').value.trim() || 'tet-2027'
    };
    localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify(cloudCfg));
    await initCloudSync();
    showToast('Đã lưu cấu hình Supabase!');
  });

  document.getElementById('btn-cloud-pull').addEventListener('click', () => pullFromCloud(false, true));
  document.getElementById('btn-cloud-push').addEventListener('click', () => pushToCloud(true));
  document.getElementById('btn-cloud-disconnect').addEventListener('click', () => {
    disconnectCloud();
    localStorage.removeItem(CLOUD_CFG_KEY);
    cloudCfg = { SUPABASE_URL: '', SUPABASE_ANON_KEY: '', STORE_ID: 'tet-2027' };
    document.getElementById('cfg-supabase-url').value = '';
    document.getElementById('cfg-supabase-key').value = '';
    setCloudUI('', 'Cloud: Offline', 'Trạng thái: Đã ngắt kết nối (lưu cục bộ trên máy này)');
    showToast('Đã ngắt kết nối Cloud');
  });

  // Initial render & Cloud Sync
  renderAll();
  initCloudSync();
})();
