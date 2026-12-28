// Dữ liệu mặc định cho Web App Quản Lý Đơn Tết & Công Thức - HƯƠNG TẾT (Sau Chung Cư)
// Dựa trên cấu trúc file Excel Đơn Tết 2026 & Concept Tết Đinh Mùi 2027

window.HUONG_TET_DEFAULTS = (function () {
  function offsetDate(days) {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  return {
    weights: [250, 500, 1000],

    // Bảng giá theo Khối lượng (g) hoặc theo Set (SL)
    priceList: [
      { id: 'banh-dua', name: 'Bánh Dứa', note: 'Hương Nắng', type: 'weight', prices: { 250: 130000, 500: 250000, 1000: 480000 } },
      { id: 'keo-nougat', name: 'Kẹo Nougat', note: 'Hương Nhà', type: 'weight', prices: { 250: 130000, 500: 250000, 1000: 480000 } },
      { id: 'banh-hanh', name: 'Bánh Hành', note: 'Hương Bếp', type: 'weight', prices: { 250: 120000, 500: 230000, 1000: 450000 } },
      { id: 'banh-matcha', name: 'Bánh Matcha', note: 'Vị Matcha', type: 'weight', prices: { 250: 120000, 500: 230000, 1000: 450000 } },
      { id: 'banh-macca', name: 'Bánh Macca', note: 'Hương Đất', type: 'weight', prices: { 250: 140000, 500: 270000, 1000: 520000 } },
      { id: 'set-tron-huong', name: 'Set Trọn Hương', note: 'Hộp 4 món', type: 'set', unitPrice: 550000 },
      { id: 'set-huong-nha', name: 'Set Hương Nhà', note: 'Hộp 3 món', type: 'set', unitPrice: 420000 },
      { id: 'set-hi-hung', name: 'Set Hí Hửng', note: 'Set quà Tết', type: 'set', unitPrice: 320000 }
    ],

    // Công thức gốc (theo sheet 'ct' của file Excel + bổ sung Bánh Macca)
    recipes: [
      {
        id: 'rec-banh-dua',
        productName: 'Bánh Dứa',
        subtitle: 'Hương Nắng · Vỏ bơ + nhân dứa sên',
        baseWeight: 500,
        customBatchWeight: 5000,
        ingredients: [
          { id: 'i1', name: 'Bơ', amount: 100, unit: 'g' },
          { id: 'i2', name: 'Bột mì số 8 (s8)', amount: 160, unit: 'g' },
          { id: 'i3', name: 'Đường', amount: 30, unit: 'g' },
          { id: 'i4', name: 'Sữa đặc', amount: 15, unit: 'g' },
          { id: 'i5', name: 'Bột sư tử (st)', amount: 15, unit: 'g' },
          { id: 'i6', name: 'Lòng đỏ trứng', amount: 1, unit: 'quả' },
          { id: 'i7', name: 'Nhân dứa', amount: 170, unit: 'g' }
        ]
      },
      {
        id: 'rec-keo-nougat',
        productName: 'Kẹo Nougat',
        subtitle: 'Hương Nhà · Chà bông trứng muối',
        baseWeight: 350,
        customBatchWeight: 3500,
        ingredients: [
          { id: 'n1', name: 'Bơ', amount: 50, unit: 'g' },
          { id: 'n2', name: 'Marshmallow', amount: 120, unit: 'g' },
          { id: 'n3', name: 'Bột trứng muối', amount: 10, unit: 'g' },
          { id: 'n4', name: 'Bột sữa', amount: 40, unit: 'g' },
          { id: 'n5', name: 'Chà bông', amount: 20, unit: 'g' },
          { id: 'n6', name: 'Rong biển', amount: 2, unit: 'g' },
          { id: 'n7', name: 'Trứng muối', amount: 10, unit: 'g' },
          { id: 'n8', name: 'Bánh quy', amount: 110, unit: 'g' }
        ]
      },
      {
        id: 'rec-banh-hanh',
        productName: 'Bánh Hành',
        subtitle: 'Hương Bếp · Bơ hành kẹp phô mai',
        baseWeight: 500,
        customBatchWeight: 5500,
        ingredients: [
          { id: 'h1', name: 'Bơ', amount: 50, unit: 'g' },
          { id: 'h2', name: 'Marshmallow', amount: 120, unit: 'g' },
          { id: 'h3', name: 'Bột sữa', amount: 10, unit: 'g' },
          { id: 'h4', name: 'Bột phô mai', amount: 15, unit: 'g' }
        ]
      },
      {
        id: 'rec-banh-macca',
        productName: 'Bánh Macca',
        subtitle: 'Hương Đất · Bánh quy hạt macca (mẫu)',
        baseWeight: 500,
        customBatchWeight: 2000,
        ingredients: [
          { id: 'm1', name: 'Bơ', amount: 120, unit: 'g' },
          { id: 'm2', name: 'Bột mì số 8 (s8)', amount: 200, unit: 'g' },
          { id: 'm3', name: 'Đường', amount: 70, unit: 'g' },
          { id: 'm4', name: 'Hạt macca rang', amount: 100, unit: 'g' },
          { id: 'm5', name: 'Lòng đỏ trứng', amount: 1, unit: 'quả' }
        ]
      }
    ],

    // Định mức túi / bao bì (theo sheet 'túi')
    packaging: [
      { id: 'pkg-1', name: 'Túi bánh quy', products: ['Bánh Hành', 'Bánh Matcha', 'Bánh Macca'], per500g: 45, inStock: 1200, unit: 'túi' },
      { id: 'pkg-2', name: 'Túi nougat', products: ['Kẹo Nougat'], per500g: 50, inStock: 1200, unit: 'túi' },
      { id: 'pkg-3', name: 'Xô / Hũ bánh dứa', products: ['Bánh Dứa'], per500g: 1, inStock: 30, unit: 'hũ' }
    ],

    // Đơn hàng mẫu Tết 2027 để xem thử (có thể xóa hoặc sửa ngay)
    orders: [
      { id: 'ord-1', done: true, paid: true, customer: 'Chị Ngọc', product: 'Bánh Dứa', weight: 500, qty: '', pickupDate: offsetDate(-1), customMoney: null, phone: 'Fanpage', note: 'Ngọc Ngố' },
      { id: 'ord-2', done: false, paid: true, customer: 'Mẹ Thúy', product: 'Kẹo Nougat', weight: 500, qty: '', pickupDate: offsetDate(0), customMoney: null, phone: '', note: 'Giao trong hôm nay' },
      { id: 'ord-3', done: false, paid: false, customer: 'Chị Hà (SCC)', product: 'Bánh Hành', weight: 500, qty: '', pickupDate: offsetDate(0), customMoney: null, phone: 'Zalo Chan', note: '' },
      { id: 'ord-4', done: false, paid: true, customer: 'Chị Hà (SCC)', product: 'Bánh Dứa', weight: 1000, qty: '', pickupDate: offsetDate(1), customMoney: null, phone: 'Zalo Chan', note: 'Chia 2 túi 500g' },
      { id: 'ord-5', done: false, paid: false, customer: 'Anh Tùng', product: 'Set Trọn Hương', weight: '', qty: 2, pickupDate: offsetDate(1), customMoney: null, phone: '0704 599 681', note: 'Hộp mành tre + đai giấy' },
      { id: 'ord-6', done: false, paid: false, customer: 'Khánh Linh (bạn Thư)', product: 'Kẹo Nougat', weight: 1000, qty: '', pickupDate: offsetDate(3), customMoney: null, phone: '', note: '' },
      { id: 'ord-7', done: false, paid: false, customer: 'Chị Mây', product: 'Bánh Macca', weight: 500, qty: '', pickupDate: offsetDate(4), customMoney: null, phone: '', note: 'Thử vị mới' }
    ],

    // Chi phí mẫu (theo sheet 'Chi')
    expenses: [
      { id: 'exp-1', date: offsetDate(-2), vendor: 'Minh Châu', amount: 240000, note: 'Nguyên liệu bánh' },
      { id: 'exp-2', date: offsetDate(-1), vendor: 'Hạnh Phát', amount: 810000, note: 'Bơ, bột, marshmallow' },
      { id: 'exp-3', date: offsetDate(0), vendor: 'Shopee', amount: 390000, note: 'Túi & hộp tre' }
    ]
  };
})();
