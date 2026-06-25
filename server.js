// ============ API LAYER ============
var API = 'http://localhost:3000';
var TOKEN = localStorage.getItem('jb_token') || null;

function api(method, path, data, skipAuth) {
    var opts = {
        method: method,
        headers: { 'Content-Type': 'application/json' }
    };
    if (TOKEN && !skipAuth) opts.headers['Authorization'] = 'Bearer ' + TOKEN;
    if (data) opts.body = JSON.stringify(data);
    return fetch(API + path, opts).then(function(r) {
        if (r.status === 401) { doLogout(); throw new Error('Unauthorized'); }
        return r.json().then(function(d) {
            if (d.error) throw new Error(d.error);
            return d;
        });
    });
}

// ============ STATE ============
var currentUser = null;
var currentPage = 'dashboard';
var billingCart = [];
var billingCustomer = null;

// Cached data (fetched from API, used for display)
var cachedSettings = {};
var cachedRates = {};
var cachedProducts = [];
var cachedCustomers = [];
var cachedInvoices = [];

// ============ UTILS ============
function $(id) { return document.getElementById(id); }
function toast(msg, type) {
    type = type || 'success';
    var t = document.createElement('div');
    t.className = 'toast toast-' + type;
    t.innerHTML = '<i class="fas fa-' + (type==='success'?'check-circle':type==='error'?'exclamation-circle':'info-circle') + ' mr-2"></i>' + msg;
    $('toastContainer').appendChild(t);
    setTimeout(function() { t.style.opacity='0'; t.style.transform='translateX(100%)'; t.style.transition='all .3s'; setTimeout(function(){t.remove()},300); }, 3000);
}
function formatCurrency(n) { return '\u20B9' + Number(n||0).toLocaleString('en-IN',{minimumFractionDigits:2,maximumFractionDigits:2}); }
function formatDate(d) { if(!d) return '-'; return new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'}); }
function formatDateTime(d) { if(!d) return '-'; return new Date(d).toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'}); }
function catBadge(cat) {
    var m={gold:'badge-gold',silver:'badge-silver',diamond:'badge-diamond',platinum:'badge-platinum',other:'badge-other'};
    var l={gold:'Gold',silver:'Silver',diamond:'Diamond',platinum:'Platinum',other:'Other'};
    return '<span class="badge '+(m[cat]||'badge-other')+'">'+(l[cat]||cat)+'</span>';
}
function getRate(cat, purity) {
    if (cat==='gold' && purity==='22K') return cachedRates.gold22k || 0;
    if (cat==='gold' && purity==='18K') return cachedRates.gold18k || 0;
    if (cat==='silver') return cachedRates.silver || 0;
    if (cat==='platinum') return cachedRates.platinum || 0;
    return 0;
}
function todayStr() { return new Date().toISOString().split('T')[0]; }

// ============ DATA FETCHERS ============
function fetchSettings() {
    return api('GET', '/api/settings').then(function(d) {
        cachedSettings = d;
        return d;
    });
}
function fetchRates() {
    return api('GET', '/api/rates').then(function(d) { cachedRates = d; return d; });
}
function fetchProducts() {
    return api('GET', '/api/products').then(function(d) { cachedProducts = d; return d; });
}
function fetchCustomers() {
    return api('GET', '/api/customers').then(function(d) { cachedCustomers = d; return d; });
}
function fetchInvoices() {
    return api('GET', '/api/invoices').then(function(d) { cachedInvoices = d; return d; });
}

// ============ AUTH ============
function doLogin() {
    var u = $('loginUser').value.trim();
    var p = $('loginPass').value;
    if (!u || !p) { toast('Enter username and password','error'); return; }

    api('POST', '/api/auth/login', { username: u, password: p }, true).then(function(data) {
        TOKEN = data.token;
        currentUser = data.user;
        localStorage.setItem('jb_token', TOKEN);

        $('loginScreen').style.display = 'none';
        $('roleLabel').textContent = currentUser.role === 'admin' ? 'Administrator' : 'Cashier';
        buildSidebar();

        // Pre-fetch data
        fetchSettings().then(function() { return fetchRates(); }).then(function() {
            navigate('dashboard');
        });
        toast('Welcome, ' + currentUser.name);
    }).catch(function(err) {
        toast(err.message, 'error');
    });
}

function doLogout() {
    TOKEN = null;
    currentUser = null;
    billingCart = [];
    billingCustomer = null;
    localStorage.removeItem('jb_token');
    $('loginScreen').style.display = 'flex';
    $('pageContent').innerHTML = '';
}

 $('loginPass').addEventListener('keydown', function(e) { if(e.key==='Enter') doLogin(); });
 $('loginUser').addEventListener('keydown', function(e) { if(e.key==='Enter') $('loginPass').focus(); });

// Try auto-login on page load
(function() {
    if (TOKEN) {
        api('GET', '/api/auth/me').then(function(user) {
            currentUser = user;
            $('loginScreen').style.display = 'none';
            $('roleLabel').textContent = user.role === 'admin' ? 'Administrator' : 'Cashier';
            buildSidebar();
            fetchSettings().then(function() { return fetchRates(); }).then(function() {
                navigate('dashboard');
            });
        }).catch(function() {
            localStorage.removeItem('jb_token');
            TOKEN = null;
        });
    }
})();

// ============ DARK MODE ============
function toggleDark() { document.documentElement.classList.toggle('dark'); }

// ============ SIDEBAR ============
function toggleSidebar() {
    $('sidebar').classList.toggle('open');
    $('sidebarOverlay').classList.toggle('hidden');
}
function buildSidebar() {
    var isAdmin = currentUser.role === 'admin';
    var links = [
        { id:'dashboard', icon:'fa-th-large', label:'Dashboard', admin:false },
        { id:'billing', icon:'fa-cash-register', label:'New Bill', admin:false, hl:true },
        { id:'customers', icon:'fa-users', label:'Customers', admin:false },
        { id:'products', icon:'fa-ring', label:'Products', admin:true },
        { id:'inventory', icon:'fa-warehouse', label:'Inventory', admin:true },
        { id:'invoices', icon:'fa-file-invoice', label:'Bill History', admin:false },
        { id:'reports', icon:'fa-chart-bar', label:'Reports', admin:true },
        { id:'rates', icon:'fa-coins', label:'Metal Rates', admin:true },
        { id:'settings', icon:'fa-cog', label:'Settings', admin:true },
    ];
    var html = '';
    for (var i=0; i<links.length; i++) {
        var l = links[i];
        if (l.admin && !isAdmin) continue;
        html += '<div class="sidebar-link '+(l.id===currentPage?'active':'')+'" onclick="navigate(\''+l.id+'\')">';
        html += '<i class="fas '+l.icon+' w-5 text-center"></i><span>'+l.label+'</span>';
        if (l.hl) html += '<span class="ml-auto bg-white/20 text-[10px] px-2 py-0.5 rounded-full">FAST</span>';
        html += '</div>';
    }
    $('sidebarNav').innerHTML = html;
}
function navigate(page) {
    if (!currentUser) return;
    var isAdmin = currentUser.role==='admin';
    var restricted = ['products','inventory','reports','rates','settings'];
    if (!isAdmin && restricted.indexOf(page)!==-1) { toast('Access denied','error'); return; }
    currentPage = page;
    buildSidebar();
    renderPage();
    $('sidebar').classList.remove('open');
    $('sidebarOverlay').classList.add('hidden');
    $('mainContent').scrollTop = 0;
}

// ============ MODAL ============
function openModal(html) { $('modalBox').innerHTML = html; $('modal').classList.add('show'); }
function closeModal() { $('modal').classList.remove('show'); }

// ============ PAGE ROUTER ============
function renderPage() {
    var pages = { dashboard:renderDashboard, billing:renderBilling, customers:renderCustomers, products:renderProducts, inventory:renderInventory, invoices:renderInvoices, reports:renderReports, rates:renderRates, settings:renderSettings };
    var fn = pages[currentPage] || renderDashboard;
    fn();
}

// ============ DASHBOARD ============
function renderDashboard() {
    fetchInvoices().then(function() {
        var today = todayStr();
        var todayInvoices = cachedInvoices.filter(function(i){ return i.date && i.date.startsWith(today); });
        var todaySales = todayInvoices.reduce(function(s,i){ return s+i.total; }, 0);
        var cashSales = todayInvoices.reduce(function(s,i){ return s+(i.payment_cash||0); }, 0);
        var upiCardSales = todayInvoices.reduce(function(s,i){ return s+(i.payment_upi||0)+(i.payment_card||0)+(i.payment_bank||0); }, 0);

        fetchProducts().then(function() {
            var lowStock = cachedProducts.filter(function(p){ return p.stock <= 5; });
            var recentBills = cachedInvoices.slice(0, 5);

            var lowStockHTML = '';
            if (lowStock.length) {
                for (var i=0;i<lowStock.length;i++) {
                    var p = lowStock[i];
                    lowStockHTML += '<div class="flex items-center justify-between py-2 px-3 rounded-lg bg-red-50 dark:bg-red-900/10"><div class="flex items-center gap-3">'+catBadge(p.category)+'<span class="text-sm font-medium">'+p.name+'</span></div><span class="text-sm font-bold text-red-600 dark:text-red-400">'+p.stock+' left</span></div>';
                }
            } else { lowStockHTML = '<p class="text-stone-400 text-sm text-center py-6">All items are well stocked</p>'; }

            var recentHTML = '';
            if (recentBills.length) {
                for (var i=0;i<recentBills.length;i++) {
                    var inv = recentBills[i];
                    recentHTML += '<div class="flex items-center justify-between py-2 px-3 rounded-lg hover:bg-surface-50 dark:hover:bg-surface-700 cursor-pointer" onclick="viewInvoice(\''+inv.id+'\')"><div><p class="text-sm font-semibold">'+inv.id+'</p><p class="text-xs text-stone-500 dark:text-stone-400">'+(inv.customer_name||'Walk-in')+' &bull; '+formatDate(inv.date)+'</p></div><span class="text-sm font-bold text-gold-600 dark:text-gold-400">'+formatCurrency(inv.total)+'</span></div>';
                }
            } else { recentHTML = '<p class="text-stone-400 text-sm text-center py-6">No bills yet</p>'; }

            $('pageContent').innerHTML = '<div class="fade-in">'+
                '<div class="flex items-center justify-between mb-8"><div><h1 class="font-display text-3xl font-bold">Dashboard</h1><p class="text-stone-500 dark:text-stone-400 text-sm mt-1">'+new Date().toLocaleDateString('en-IN',{weekday:'long',day:'numeric',month:'long',year:'numeric'})+'</p></div><button onclick="navigate(\'billing\')" class="btn-gold text-base px-8 py-3 hidden md:flex items-center gap-2"><i class="fas fa-plus"></i> New Bill</button></div>'+
                '<div class="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">'+
                    '<div class="stat-card bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700"><div class="flex items-center gap-3 mb-3"><div class="w-10 h-10 rounded-xl bg-gold-100 dark:bg-gold-900/30 flex items-center justify-center"><i class="fas fa-indian-rupee-sign text-gold-600 dark:text-gold-400"></i></div><span class="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Today Sales</span></div><p class="text-2xl font-bold">'+formatCurrency(todaySales)+'</p></div>'+
                    '<div class="stat-card bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700"><div class="flex items-center gap-3 mb-3"><div class="w-10 h-10 rounded-xl bg-emerald-100 dark:bg-emerald-900/30 flex items-center justify-center"><i class="fas fa-receipt text-emerald-600 dark:text-emerald-400"></i></div><span class="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Total Bills</span></div><p class="text-2xl font-bold">'+cachedInvoices.length+'</p></div>'+
                    '<div class="stat-card bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700"><div class="flex items-center gap-3 mb-3"><div class="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-900/30 flex items-center justify-center"><i class="fas fa-money-bill-wave text-amber-600 dark:text-amber-400"></i></div><span class="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Cash Sales</span></div><p class="text-2xl font-bold">'+formatCurrency(cashSales)+'</p></div>'+
                    '<div class="stat-card bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700"><div class="flex items-center gap-3 mb-3"><div class="w-10 h-10 rounded-xl bg-blue-100 dark:bg-blue-900/30 flex items-center justify-center"><i class="fas fa-credit-card text-blue-600 dark:text-blue-400"></i></div><span class="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">UPI / Card</span></div><p class="text-2xl font-bold">'+formatCurrency(upiCardSales)+'</p></div>'+
                '</div>'+
                '<div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-5 mb-6"><div class="flex items-center gap-2 mb-4"><div class="pulse-dot"></div><h3 class="font-semibold text-sm">Live Metal Rates</h3></div><div class="grid grid-cols-2 md:grid-cols-4 gap-4">'+
                    '<div class="bg-gold-50 dark:bg-gold-900/20 rounded-xl p-4 text-center"><p class="text-xs text-gold-700 dark:text-gold-400 font-semibold mb-1">Gold 22K</p><p class="text-xl font-bold text-gold-800 dark:text-gold-300">'+formatCurrency(cachedRates.gold22k)+'/g</p></div>'+
                    '<div class="bg-gold-50 dark:bg-gold-900/20 rounded-xl p-4 text-center"><p class="text-xs text-gold-700 dark:text-gold-400 font-semibold mb-1">Gold 18K</p><p class="text-xl font-bold text-gold-800 dark:text-gold-300">'+formatCurrency(cachedRates.gold18k)+'/g</p></div>'+
                    '<div class="bg-slate-50 dark:bg-slate-800/50 rounded-xl p-4 text-center"><p class="text-xs text-slate-600 dark:text-slate-400 font-semibold mb-1">Silver 925</p><p class="text-xl font-bold text-slate-700 dark:text-slate-300">'+formatCurrency(cachedRates.silver)+'/g</p></div>'+
                    '<div class="bg-sky-50 dark:bg-sky-900/20 rounded-xl p-4 text-center"><p class="text-xs text-sky-600 dark:text-sky-400 font-semibold mb-1">Platinum</p><p class="text-xl font-bold text-sky-700 dark:text-sky-300">'+formatCurrency(cachedRates.platinum)+'/g</p></div>'+
                '</div></div>'+
                '<div class="grid lg:grid-cols-2 gap-6">'+
                    '<div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-5"><h3 class="font-semibold text-sm mb-4"><i class="fas fa-exclamation-triangle text-amber-500 mr-2"></i>Low Stock Alert</h3><div class="space-y-2">'+lowStockHTML+'</div></div>'+
                    '<div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-5"><h3 class="font-semibold text-sm mb-4"><i class="fas fa-clock text-gold-500 mr-2"></i>Recent Bills</h3><div class="space-y-2">'+recentHTML+'</div></div>'+
                '</div></div>';
        });
    });
}

// ============ BILLING ============
function renderBilling() {
    if (billingCart.length===0 && !billingCustomer) {
        $('pageContent').innerHTML = '<div class="fade-in max-w-lg mx-auto pt-16"><div class="text-center mb-8"><div class="w-16 h-16 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-gold-400 to-gold-600 flex items-center justify-center"><i class="fas fa-cash-register text-white text-2xl"></i></div><h1 class="font-display text-3xl font-bold">New Bill</h1><p class="text-stone-500 dark:text-stone-400 text-sm mt-1">Select or add a customer to begin</p></div><div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-6 space-y-4"><div><label class="block text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1.5 uppercase tracking-wider">Search Customer</label><input id="billCustSearch" type="text" class="input-field" placeholder="Type name or mobile..." oninput="searchBillCustomer(this.value)"><div id="billCustResults" class="mt-2 space-y-1 max-h-48 overflow-y-auto"></div></div><div class="text-center text-xs text-stone-400">- or -</div><button onclick="quickAddCustomer()" class="btn-outline w-full"><i class="fas fa-user-plus mr-2"></i>Add New Customer</button><button onclick="startWalkIn()" class="btn-gold w-full py-3"><i class="fas fa-walking mr-2"></i>Walk-in Customer</button></div></div>';
    } else {
        renderBillingScreen();
    }
}

function searchBillCustomer(q) {
    var res = $('billCustResults');
    if (!q.trim()) { res.innerHTML=''; return; }
    api('GET', '/api/customers?q=' + encodeURIComponent(q)).then(function(found) {
        var html = '';
        for (var i=0;i<found.length;i++) {
            var c = found[i];
            html += '<div class="flex items-center justify-between p-3 rounded-lg hover:bg-gold-50 dark:hover:bg-gold-900/10 cursor-pointer transition-colors" onclick="selectBillCustomer('+c.id+')"><div><p class="text-sm font-semibold">'+c.name+'</p><p class="text-xs text-stone-500">'+c.mobile+'</p></div><i class="fas fa-chevron-right text-stone-400 text-xs"></i></div>';
        }
        res.innerHTML = html || '<p class="text-stone-400 text-sm text-center py-2">No customer found</p>';
    });
}

function selectBillCustomer(id) {
    var c = cachedCustomers.find(function(x){return x.id===id}) || { id:0, name:'Walk-in', mobile:'' };
    billingCustomer = c;
    renderBillingScreen();
}

function startWalkIn() {
    billingCustomer = { id: 0, name: 'Walk-in Customer', mobile: '', address: '' };
    renderBillingScreen();
}

function quickAddCustomer() {
    openModal('<h3 class="font-display text-xl font-bold mb-4">Add Customer</h3><div class="space-y-3"><div><label class="block text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1">Name *</label><input id="qcName" class="input-field" placeholder="Customer name"></div><div><label class="block text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1">Mobile *</label><input id="qcMobile" class="input-field" placeholder="Mobile number" maxlength="10"></div><div><label class="block text-xs font-semibold text-stone-500 dark:text-stone-400 mb-1">Address</label><input id="qcAddr" class="input-field" placeholder="Optional"></div><button onclick="saveQuickCustomer()" class="btn-gold w-full">Add & Continue</button></div>');
}

function saveQuickCustomer() {
    var name = $('qcName').value.trim(), mobile = $('qcMobile').value.trim();
    if (!name || !mobile) { toast('Name and mobile required','error'); return; }
    api('POST', '/api/customers', { name: name, mobile: mobile, address: $('qcAddr').value.trim() }).then(function(data) {
        cachedCustomers.push({ id: data.id, name: name, mobile: mobile, address: $('qcAddr').value.trim() });
        closeModal();
        billingCustomer = { id: data.id, name: name, mobile: mobile };
        renderBillingScreen();
        toast('Customer added');
    }).catch(function(err) { toast(err.message, 'error'); });
}

function renderBillingScreen() {
    var c = billingCustomer;
    var subtotal = billingCart.reduce(function(s,i){return s+i.total},0);
    var gstAmt = cachedSettings.gst_enabled === 'true' ? subtotal * Number(cachedSettings.gst_rate||3) / 100 : 0;
    var discount = billingCart._discount || 0;
    var grandTotal = subtotal + gstAmt - discount;
    var pm = billingCart._payMethod || 'cash';

    var cartRows = '';
    for (var idx=0; idx<billingCart.length; idx++) {
        var item = billingCart[idx];
        cartRows += '<tr><td><div class="font-semibold text-sm">'+item.name+'</div><div class="text-xs text-stone-400">'+item.purity+'</div></td>'+
            '<td><input type="number" step="0.01" value="'+item.weight+'" class="input-field w-20 py-1.5 text-sm text-center" onchange="updateCartItem('+idx+',\'weight\',this.value)"></td>'+
            '<td class="text-sm">'+formatCurrency(item.rate)+'</td><td class="text-sm">'+formatCurrency(item.metalValue)+'</td>'+
            '<td><input type="number" value="'+item.makingCharge+'" class="input-field w-20 py-1.5 text-sm text-center" onchange="updateCartItem('+idx+',\'makingCharge\',this.value)"></td>'+
            '<td class="text-sm">'+item.wastage+'%</td>'+
            '<td><input type="number" value="'+item.stoneCharge+'" class="input-field w-20 py-1.5 text-sm text-center" onchange="updateCartItem('+idx+',\'stoneCharge\',this.value)"></td>'+
            '<td class="font-semibold text-sm text-gold-600 dark:text-gold-400">'+formatCurrency(item.total)+'</td>'+
            '<td><button onclick="removeCartItem('+idx+')" class="text-red-400 hover:text-red-600"><i class="fas fa-trash-alt text-sm"></i></button></td></tr>';
    }

    var splitHTML = '';
    if (pm==='split') {
        var sp = billingCart._split || {cash:0,upi:0,card:0,bank:0};
        var remaining = Math.max(0, grandTotal - sp.cash - sp.upi - sp.card - sp.bank);
        splitHTML = '<div class="space-y-2 pl-2 border-l-2 border-gold-300 dark:border-gold-700">'+
            '<div class="flex items-center gap-2"><span class="text-xs w-12 text-stone-500">Cash</span><input type="number" id="splitCash" class="input-field py-1 text-sm" value="'+sp.cash+'" oninput="updateSplit()"></div>'+
            '<div class="flex items-center gap-2"><span class="text-xs w-12 text-stone-500">UPI</span><input type="number" id="splitUpi" class="input-field py-1 text-sm" value="'+sp.upi+'" oninput="updateSplit()"></div>'+
            '<div class="flex items-center gap-2"><span class="text-xs w-12 text-stone-500">Card</span><input type="number" id="splitCard" class="input-field py-1 text-sm" value="'+sp.card+'" oninput="updateSplit()"></div>'+
            '<div class="flex items-center gap-2"><span class="text-xs w-12 text-stone-500">Bank</span><input type="number" id="splitBank" class="input-field py-1 text-sm" value="'+sp.bank+'" oninput="updateSplit()"></div>'+
            '<p class="text-xs text-stone-500">Remaining: <strong>'+formatCurrency(remaining)+'</strong></p></div>';
    }

    $('pageContent').innerHTML = '<div class="fade-in"><div class="flex items-center gap-4 mb-6"><button onclick="billingCart=[];billingCustomer=null;renderBilling()" class="w-10 h-10 rounded-xl border border-surface-200 dark:border-surface-700 flex items-center justify-center hover:bg-surface-100 dark:hover:bg-surface-700"><i class="fas fa-arrow-left text-stone-500"></i></button><div class="flex-1"><h1 class="font-display text-2xl font-bold">New Bill</h1><p class="text-sm text-stone-500 dark:text-stone-400">'+c.name+(c.mobile?' &bull; '+c.mobile:'')+'</p></div><div class="flex items-center gap-2"><div class="pulse-dot"></div><span class="text-xs text-stone-500 dark:text-stone-400">Live Rates</span></div></div>'+
        '<div class="grid lg:grid-cols-3 gap-6"><div class="lg:col-span-2 space-y-4">'+
            '<div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-4"><div class="flex gap-2"><div class="relative flex-1"><i class="fas fa-search absolute left-3 top-1/2 -translate-y-1/2 text-stone-400 text-sm"></i><input id="billProductSearch" type="text" class="input-field pl-10" placeholder="Search product by name, barcode..." oninput="searchBillProduct(this.value)"></div><button onclick="openAddProductModal()" class="btn-outline px-4"><i class="fas fa-plus"></i></button></div><div id="billProductResults" class="mt-3 space-y-1 max-h-64 overflow-y-auto"></div></div>'+
            '<div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl overflow-hidden"><div class="p-4 border-b border-surface-200 dark:border-surface-700"><h3 class="font-semibold text-sm"><i class="fas fa-shopping-bag text-gold-500 mr-2"></i>Cart Items ('+billingCart.length+')</h3></div>'+
            (billingCart.length ? '<div class="overflow-x-auto"><table><thead><tr><th>Product</th><th>Weight</th><th>Rate/g</th><th>Metal</th><th>Making</th><th>Wastage</th><th>Stone</th><th>Total</th><th></th></tr></thead><tbody>'+cartRows+'</tbody></table></div>' : '<div class="p-10 text-center text-stone-400 text-sm"><i class="fas fa-box-open text-3xl mb-3 block opacity-30"></i>Search and add products to cart</div>')+
            '</div></div>'+
            '<div class="space-y-4"><div class="bg-white dark:bg-surface-800 border border-surface-200 dark:border-surface-700 rounded-2xl p-5 sticky top-6">'+
                '<h3 class="font-semibold text-sm mb-4">Bill Summary</h3>'+
                '<div class="space-y-3 text-sm"><div class="flex justify-between"><span class="text-stone-500 dark:text-stone-400">Subtotal</span><span class="font-medium">'+formatCurrency(subtotal)+'</span></div>'+
                (cachedSettings.gst_enabled === 'true' ? '<div class="flex justify-between"><span class="text-stone-500 dark:text-stone-400">GST ('+cachedSettings.gst_rate+'%)</span><span class="font-medium">'+formatCurrency(gstAmt)+'</span></div>' : '')+
                '<div class="flex justify-between items-center"><span class="text-stone-500 dark:text-stone-400">Discount</span><div class="flex items-center gap-1"><span class="text-stone-400">\u20B9</span><input type="number" id="billDiscount" value="'+discount+'" class="input-field w-24 py-1 text-sm text-right" onchange="billingCart._discount=Number(this.value);renderBillingScreen()"></div></div>'+
                '<div class="border-t border-surface-200 dark:border-surface-700 pt-3 flex justify-between"><span class="font-bold">Grand Total</span><span class="font-bold text-xl text-gold-600 dark:text-gold-400">'+formatCurrency(grandTotal)+'</span></div></div>'+
                '<div class="mt-6 space-y-3"><h4 class="text-xs font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">Payment Method</h4><div class="grid grid-cols-2 gap-2">'+
                '<button onclick="setPayMethod(\'cash\')" class="py-2.5 rounded-xl border-2 text-sm font-semibold transition-all '+(pm==='cash'?'border-gold-500 bg-gold-50 dark:bg-gold-900/20 text-gold-700 dark:text-gold-400':'border-surface-200 dark:border-surface-700 text-stone-500')+'"><i class="fas fa-money-bill-wave mr-1"></i>Cash</button>'+
                '<button onclick="setPayMethod(\'upi\')" class="py-2.5 rounded-xl border-2 text-sm font-semibold transition-all '+(pm==='upi'?'border-gold-500 bg-gold-50 dark:bg-gold-900/20 text-gold-700 dark:text-gold-400':'border-surface-200 dark:border-surface-700 text-stone-500')+'"><i class="fas fa-mobile-alt mr-1"></i>UPI</button>'+
                '<button onclick="setPayMethod(\'card\')" class="py-2.5 rounded-xl border-2 text-sm font-semibold transition-all '+(pm==='card'?'border-gold-500 bg-gold-50 dark:bg-gold-900/20 text-gold-700 dark:text-gold-400':'border-surface-200 dark:border-surface-700 text-stone-500')+'"><i class="fas fa-credit-card mr-1"></i>Card</button>'+
                '<button onclick="setPayMethod(\'bank\')" class="py-2.5 rounded-xl border-2 text-sm font-semibold transition-all '+(pm==='bank'?'border-gold-500 bg-gold-50 dark:bg-gold-900/20 text-gold-700 dark:text-gold-400':'border-surface-200 dark:border-surface-700 text-stone-500')+'"><i class="fas fa-university mr-1"></i>Bank</button>'+
                '</div><button onclick="setPayMethod(\'split\')" class="w-full py-2.5 rounded-xl border-2 text-sm font-semibold transition-all '+(pm==='split'?'border-gold-500 bg-gold-50 dark:bg-gold-900/20 text-gold-700 dark:text-gold-400':'border-surface-200 dark:border-surface-700 text-stone-500')+'"><i class="fas fa-columns mr-1"></i>Split Payment</button>'+
                splitHTML+'</div>'+
                '<button onclick="completeBill()" class="btn-gold w-full py-3.5 mt-6 text-base '+(billingCart.length===0?'opacity-50 cursor-not-allowed':'')+'" '+(billingCart.length===0?'disabled':'')+'><i class="fas fa-check-circle mr-2"></i>Complete Bill</button>'+
            '</div></div></div></div>';
}

function searchBillProduct(q) {
    var res = $('billProductResults');
    if (!q.trim()) { res.innerHTML = ''; return; }
    api('GET', '/api/products?q=' + encodeURIComponent(q)).then(function(found) {
        var html = '';
        for (var i=0;i<found.length;i++) {
            var p = found[i];
            html += '<div class="flex items-center justify-between p-3 rounded-lg hover:bg-gold-50 dark:hover:bg-gold-900/10 cursor-pointer transition-colors" onclick="addToCart('+p.id+')"><div class="flex items-center gap-3">'+catBadge(p.category)+'<div><p class="text-sm font-semibold">'+p.name+'</p><p class="text-xs text-stone-500">'+p.purity+' &bull; Stock: '+p.stock+(p.barcode?' &bull; '+p.barcode:'')+'</p></div></div><div class="text-right"><p class="text-sm font-bold text-gold-600 dark:text-gold-400">'+formatCurrency(getRate(p.category, p.purity))+'/g</p><p class="text-xs text-stone-400">MC: '+formatCurrency(p.making_charge)+'</p></div></div>';
        }
        res.innerHTML = html || '<p class="text-stone-400 text-sm text-center py-2">No product found</p>';
    });
}

function addToCart(productId) {
    var p = cachedProducts.find(function(x){return x.id===productId});
    if (!p) return;
    if (p.stock <= 0) { toast('Out of stock','error'); return; }
    var rate = getRate(p.category, p.purity);
    var metalValue = p.weight * rate;
    var wastageValue = metalValue * p.wastage / 100;
    var total = metalValue + wastageValue + p.making_charge + p.stone_charge;
    billingCart.push({ productId:p.id, name:p.name, category:p.category, purity:p.purity, weight:p.weight, rate:rate, metalValue:metalValue, makingCharge:p.making_charge, wastage:p.wastage, wastageValue:wastageValue, stoneCharge:p.stone_charge, total:total });
    if (!billingCart._discount) billingCart._discount = 0;
    if (!billingCart._payMethod) billingCart._payMethod = 'cash';
    if (!billingCart._split) billingCart._split = {cash:0,upi:0,card:0,bank:0};
    toast(p.name + ' added to cart');
    renderBillingScreen();
}

function updateCartItem(idx, field, val) {
    var item = billingCart[idx]; if (!item) return;
    item[field] = Number(val);
    item.metalValue = item.weight * item.rate;
    item.wastageValue = item.metalValue * item.wastage / 100;
    item.total = item.metalValue + item.wastageValue + item.makingCharge + item.stoneCharge;
    renderBillingScreen();
}
function removeCartItem(idx) { billingCart.splice(idx, 1); renderBillingScreen(); }
function setPayMethod(m) { billingCart._payMethod = m; if (m==='split' && !billingCart._split) billingCart._split = {cash:0,upi:0,card:0,bank:0}; renderBillingScreen(); }
function updateSplit() { billingCart._split = { cash:Number($('splitCash')?$('splitCash').value:0), upi:Number($('splitUpi')?$('splitUpi').value:0), card:Number($('splitCard')?$('splitCard').value:0), bank:Number($('splitBank')?$('splitBank').value:0) }; renderBillingScreen(); }

function completeBill() {
    if (billingCart.length===0) return;
    var subtotal = billingCart.reduce(function(s,i){return s+i.total},0);
    var gstAmt = cachedSettings.gst_enabled === 'true' ? subtotal * Number(cachedSettings.gst_rate||3) / 100 : 0;
    var discount = billingCart._discount || 0;
    var grandTotal = subtotal + gstAmt - discount;
    var pm = billingCart._payMethod || 'cash';
    var payment = {cash:0,upi:0,card:0,bank:0};
    if (pm==='split') { payment = JSON.parse(JSON.stringify(billingCart._split)); } else { payment[pm] = grandTotal; }
    var paidTotal = payment.cash + payment.upi + payment.card + payment.bank;
    if (Math.abs(paidTotal - grandTotal) > 0.5) { toast('Payment mismatch','error'); return; }

    var items = billingCart.map(function(i){ return { productId:i.productId, name:i.name, category:i.category, purity:i.purity, weight:i.weight, rate:i.rate, metalValue:i.metalValue, makingCharge:i.makingCharge, wastage:i.wastage, wastageValue:i.wastageValue, stoneCharge:i.stoneCharge, total:i.total }; });

    api('POST', '/api/invoices', { customer_id: billingCustomer.id || null, items: items, discount: discount, payment: payment }).then(function(inv) {
        var savedCart = JSON.parse(JSON.stringify(billingCart));
        var savedCustomer = JSON.parse(JSON.stringify(billingCustomer));
        billingCart = []; billingCustomer = null;
        // Fetch fresh invoice with items for display
        api('GET', '/api/invoices/' + inv.id).then(function(fullInv) {
            showInvoice(fullInv, savedCustomer, fullInv.items);
        });
        toast('Bill completed successfully');
    }).catch(function(err) { toast(err.message, 'error'); });
}

// ============ INVOICE VIEW ============
function showInvoice(invoice, customer, items) {
    var cust = customer || invoice.customer || {name:'Walk-in Customer',mobile:'',address:''};
    var invItems = items || invoice.items;
    var s = cachedSettings;
    var itemRows = '';
    for (var i=0;i<invItems.length;i++) {
        var it = invItems[i];
        itemRows += '<tr><td style="padding:5px 4px;border-bottom:1px solid #F5F5F4">'+it.name+'<br><span style="color:#A8A29E;font-size:9px">MC:'+formatCurrency(it.making_charge||it.makingCharge)+' W:'+it.wastage+'% S:'+formatCurrency(it.stone_charge||it.stoneCharge)+'</span></td><td style="padding:5px 4px;text-align:right;border-bottom:1px solid #F5F5F4">'+it.weight+'g</td><td style="padding:5px 4px;text-align:right;border-bottom:1px solid #F5F5F4">'+formatCurrency(it.rate)+'</td><td style="padding:5px 4px;text-align:right;border-bottom:1px solid #F5F5F4">'+formatCurrency(it.total)+'</td></tr>';
    }
    var payText = '';
    var pc = invoice.payment_cash||invoice.payment?.cash||0, pu = invoice.payment_upi||invoice.payment?.upi||0, pcd = invoice.payment_card||invoice.payment?.card||0, pb = invoice.payment_bank||invoice.payment?.bank||0;
    if(pc) payText += 'Cash: '+formatCurrency(pc)+' ';
    if(pu) payText += 'UPI: '+formatCurrency(pu)+' ';
    if(pcd) payText += 'Card: '+formatCurrency(pcd)+' ';
    if(pb) payText += 'Bank: '+formatCurrency(pb)+' ';

    var invoiceHTML = '<div style="font-family:\'DM Sans\',sans-serif;max-width:350px;margin:0 auto;padding:20px;color:#1C1917;background:#fff"><div style="text-align:center;margin-bottom:16px">'+
        (s.shop_logo ? '<img src="'+API+s.shop_logo+'" style="width:60px;height:60px;border-radius:12px;margin:0 auto 8px;object-fit:cover">' : '<div style="width:50px;height:50px;border-radius:12px;background:linear-gradient(135deg,#D4A017,#F5B800);margin:0 auto 8px;display:flex;align-items:center;justify-content:center"><i class="fas fa-gem" style="color:#fff;font-size:22px"></i></div>')+
        '<h2 style="font-family:\'Playfair Display\',serif;font-size:22px;font-weight:700;margin:0">'+(s.shop_name||'JewelBill')+'</h2><p style="font-size:11px;color:#78716C;margin:4px 0 0;white-space:pre-line">'+(s.shop_address||'')+'</p><p style="font-size:11px;color:#78716C;margin:2px 0">'+(s.shop_phone||'')+'</p>'+
        (s.gst_number ? '<p style="font-size:10px;color:#A8A29E;margin:2px 0">GSTIN: '+s.gst_number+'</p>' : '')+
        '</div><div style="border-top:1.5px dashed #D4A017;margin:12px 0"></div>'+
        '<div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px"><span><strong>Invoice:</strong> '+invoice.id+'</span><span>'+formatDateTime(invoice.date)+'</span></div>'+
        '<div style="font-size:12px;margin-bottom:12px"><strong>Customer:</strong> '+cust.name+(cust.mobile?' &bull; '+cust.mobile:'')+'</div>'+
        '<table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:12px"><thead><tr style="background:#FEF3C
