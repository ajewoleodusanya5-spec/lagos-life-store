const $ = (s) => document.querySelector(s);
const money = n => new Intl.NumberFormat("en-NG",{style:"currency",currency:"NGN",maximumFractionDigits:0}).format(Number(n));
let products = [], user = null, cart = JSON.parse(localStorage.getItem("lls-cart") || "[]"), settings = null;
let toastTimer;

function toast(message) {
  const el=$("#toast"); el.textContent=message; el.classList.add("show");
  clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2600);
}
async function api(url, options={}) {
  const response = await fetch(url,{credentials:"same-origin",headers:{"Content-Type":"application/json",...(options.headers||{})},...options});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
function discount(p){return p.originalPrice>p.salePrice?Math.round((1-p.salePrice/p.originalPrice)*100):0}
function renderProducts(list=products) {
  $("#resultCount").textContent=`${list.length} package${list.length===1?"":"s"}`;
  $("#productGrid").innerHTML=list.length?list.map(p=>{
    const d=discount(p);
    return `<article class="product-card"><div class="product-visual">${d?`<span class="discount-badge">-${d}% OFF</span>`:""}<div class="package-icon">₦</div></div><div class="product-body"><h3>${escapeHtml(p.name)}</h3><div class="price-line"><span class="sale-price">${money(p.salePrice)}</span>${d?`<span class="old-price">${money(p.originalPrice)}</span>`:""}</div>${d?`<div class="save-line">You save ${money(p.originalPrice-p.salePrice)}</div>`:`<div class="save-line" style="color:#888">Great-value price</div>`}<button class="add-btn" data-add="${p.id}">＋ Add to cart</button></div></article>`;
  }).join(""):`<div class="empty-state">No packages match your search.</div>`;
}
function escapeHtml(v){return String(v).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
function saveCart(){localStorage.setItem("lls-cart",JSON.stringify(cart));$("#cartCount").textContent=cart.reduce((n,i)=>n+i.qty,0);}
function addToCart(id){const p=products.find(x=>x.id===Number(id));if(!p)return;const item=cart.find(x=>x.id===p.id);if(item)item.qty++;else cart.push({id:p.id,name:p.name,price:p.salePrice,qty:1});saveCart();toast(`${p.name} added to your cart.`);}
function openModal(html){$("#modalContent").innerHTML=html;$("#modalBackdrop").hidden=false;}
function closeModal(){$("#modalBackdrop").hidden=true;}
function authModal(mode="login"){
  const register=mode==="register";
  openModal(`<h2 id="modalTitle">${register?"Create your account":"Welcome back"}</h2><p>${register?"Join Lagos Life Store to manage your profile.":"Sign in to access your customer profile."}</p><form id="authForm">${register?`<label>Full name<input name="name" required minlength="2" maxlength="100" autocomplete="name"></label>`:""}<label>Email address<input name="email" type="email" required autocomplete="email"></label><label>Password<input name="password" type="password" required minlength="${register?8:1}" autocomplete="${register?"new-password":"current-password"}"></label><button class="form-btn">${register?"Create account":"Sign in"}</button></form><button class="switch-auth" id="switchAuth">${register?"Already have an account? Sign in":"New here? Create an account"}</button>`);
  $("#authForm").addEventListener("submit",async e=>{
    e.preventDefault();const data=Object.fromEntries(new FormData(e.target).entries());
    try{const result=await api(register?"/api/auth/register":"/api/auth/login",{method:"POST",body:JSON.stringify(data)});user=result.user;closeModal();toast(`Welcome${user.name?", "+user.name.split(" ")[0]:""}!`);updateAccountButton();}
    catch(err){toast(err.message);}
  });
  $("#switchAuth").onclick=()=>authModal(register?"login":"register");
}
function updateAccountButton(){ $("#accountBtn").textContent=user?(user.role==="admin"?"⚙":"☺"):"♙"; }
function accountView(){
  if(!user){authModal("login");return;}
  if(user.role==="admin"){adminView();return;}
  openModal(`<h2 id="modalTitle">Your account</h2><p>Manage your Lagos Life Store profile.</p><div class="admin-panel"><div class="admin-stat">Signed in as <b>${escapeHtml(user.name)}</b>${escapeHtml(user.email)}</div><button class="form-btn" id="profileBtn">Edit profile</button><button class="form-btn" id="ordersBtn" style="background:#292521">Order history</button><button class="switch-auth" id="logoutBtn">Sign out</button></div>`);
  $("#profileBtn").onclick=profileView;$("#ordersBtn").onclick=ordersView;$("#logoutBtn").onclick=logout;
}
async function profileView(){
  try{const p=await api("/api/profile");openModal(`<h2 id="modalTitle">Your profile</h2><form id="profileForm"><label>Full name<input name="name" value="${escapeHtml(p.name)}" required minlength="2"></label><label>Email<input value="${escapeHtml(p.email)}" disabled></label><button class="form-btn">Save changes</button></form>`);$("#profileForm").onsubmit=async e=>{e.preventDefault();try{const r=await api("/api/profile",{method:"PATCH",body:JSON.stringify({name:new FormData(e.target).get("name")})});user=r.user;toast("Profile updated.");accountView();}catch(err){toast(err.message);}};}catch(e){toast(e.message);}
}
async function ordersView(){
  try{const rows=await api("/api/orders");openModal(`<h2 id="modalTitle">Order history</h2><p>Your previous orders will appear here.</p>${rows.length?rows.map(o=>`<div class="cart-item"><span>Order #${o.id}<br><small>${new Date(o.created_at).toLocaleDateString()}</small></span><b>${money(o.total_amount)} · ${escapeHtml(o.status)}</b></div>`).join(""):`<div class="empty-state">No orders yet. Checkout is currently disabled.</div>`}`);}catch(e){toast(e.message);}
}
async function logout(){try{await api("/api/auth/logout",{method:"POST"});user=null;updateAccountButton();closeModal();toast("You have signed out.");}catch(e){toast(e.message);}}
function cartView(){
  if(!cart.length){openModal(`<h2 id="modalTitle">Your cart</h2><div class="empty-state">Your cart is empty. Browse packages to add something.</div><button class="form-btn" id="browseBtn">Browse packages</button>`);$("#browseBtn").onclick=closeModal;return;}
  const total=cart.reduce((n,i)=>n+i.price*i.qty,0);
  openModal(`<h2 id="modalTitle">Your cart <span style="color:#999;font:500 13px DM Sans">(${cart.reduce((n,i)=>n+i.qty,0)} items)</span></h2><p>Review your selected packages.</p>${cart.map(i=>`<div class="cart-item"><span><b>${escapeHtml(i.name)}</b><br>${money(i.price)} each</span><div class="qty-controls"><button data-qty="${i.id}" data-delta="-1">−</button>${i.qty}<button data-qty="${i.id}" data-delta="1">+</button><button data-remove="${i.id}" aria-label="Remove">×</button></div></div>`).join("")}<div class="cart-total"><span>Subtotal</span><b>${money(total)}</b></div><div class="disabled-note">Checkout and payment collection are disabled pending reseller authorisation. Your cart is saved on this device.</div><button class="form-btn" id="cartDone">Continue browsing</button>`);
  $("#cartDone").onclick=closeModal;
  document.querySelectorAll("[data-qty]").forEach(b=>b.onclick=()=>{const i=cart.find(x=>x.id===Number(b.dataset.qty));if(i)i.qty+=Number(b.dataset.delta);cart=cart.filter(x=>x.qty>0);saveCart();cartView();});
  document.querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{cart=cart.filter(x=>x.id!==Number(b.dataset.remove));saveCart();cartView();});
}
async function adminView(){
  try{
    const stats=await api("/api/admin/overview");
    openModal(`<h2 id="modalTitle">Store dashboard</h2><p>Administrator workspace · private access</p><div class="admin-panel"><div class="admin-stat">Customers<b>${stats.customers}</b></div><div class="admin-stat">Orders<b>${stats.orders}</b></div><div class="admin-stat">Recorded sales<b>${money(stats.sales)}</b></div><div class="admin-stat">Products<b>${stats.products}</b></div><div class="admin-nav"><button data-admin="products">Products & prices</button><button data-admin="customers">Customers</button><button data-admin="orders">Orders</button><button data-admin="settings">Settings</button></div><div id="adminArea"><p>Select a dashboard section above.</p></div><button class="switch-auth" id="adminLogout">Sign out</button></div>`);
    document.querySelectorAll("[data-admin]").forEach(b=>b.onclick=()=>adminSection(b.dataset.admin));
    $("#adminLogout").onclick=logout;
  }catch(e){toast(e.message);}
}
async function adminSection(section){
  const area=$("#adminArea");area.innerHTML="<p>Loading…</p>";
  try{
    if(section==="products"){
      const rows=await api("/api/admin/products");
      area.innerHTML=`<h3>Products & pricing</h3><table class="admin-table"><thead><tr><th>Package</th><th>Original ₦</th><th>Sale ₦</th><th>Live</th><th>Save</th></tr></thead><tbody>${rows.map(p=>`<tr data-row="${p.id}"><td><input data-field="name" value="${escapeHtml(p.name)}"></td><td><input data-field="originalPrice" type="number" min="0" value="${p.original_price}"></td><td><input data-field="salePrice" type="number" min="0" value="${p.sale_price}"></td><td><input data-field="active" type="checkbox" ${p.active?"checked":""}></td><td><button data-save="${p.id}">Save</button></td></tr>`).join("")}</tbody></table><h3>Add product</h3><form id="newProduct"><input name="name" placeholder="Package name" required><input name="originalPrice" type="number" min="0" placeholder="Original price" required><input name="salePrice" type="number" min="0" placeholder="Sale price" required><button class="form-btn">Add product</button></form>`;
      document.querySelectorAll("[data-save]").forEach(b=>b.onclick=async()=>{const tr=b.closest("tr");const val=f=>tr.querySelector(`[data-field="${f}"]`);try{await api(`/api/admin/products/${b.dataset.save}`,{method:"PATCH",body:JSON.stringify({name:val("name").value,originalPrice:Number(val("originalPrice").value),salePrice:Number(val("salePrice").value),active:val("active").checked})});toast("Product updated.");await loadProducts();}catch(e){toast(e.message);}});
      $("#newProduct").onsubmit=async e=>{e.preventDefault();const d=Object.fromEntries(new FormData(e.target));try{await api("/api/admin/products",{method:"POST",body:JSON.stringify({...d,originalPrice:Number(d.originalPrice),salePrice:Number(d.salePrice)})});toast("Product added.");adminSection("products");loadProducts();}catch(err){toast(err.message);}};
    }else if(section==="customers"){
      const rows=await api("/api/admin/customers");area.innerHTML=`<h3>Customers (${rows.length})</h3><table class="admin-table"><tr><th>Name</th><th>Email</th><th>Joined</th></tr>${rows.map(c=>`<tr><td>${escapeHtml(c.name)}</td><td>${escapeHtml(c.email)}</td><td>${new Date(c.created_at).toLocaleDateString()}</td></tr>`).join("")}</table>`;
    }else if(section==="orders"){
      const rows=await api("/api/admin/orders");area.innerHTML=`<h3>Orders (${rows.length})</h3>${rows.length?`<table class="admin-table"><tr><th>Order</th><th>Customer</th><th>Total</th><th>Status</th></tr>${rows.map(o=>`<tr><td>#${o.id}</td><td>${escapeHtml(o.name)}</td><td>${money(o.total_amount)}</td><td>${escapeHtml(o.status)}</td></tr>`).join("")}</table>`:"<p>No orders recorded. Checkout is disabled."}`;
    }else if(section==="settings"){
      const rows=await api("/api/admin/settings");const values=Object.fromEntries(rows.map(x=>[x.key,x.value]));
      const fields=[["store_name","Store name"],["support_number","WhatsApp number"],["payment_account_name","OPay account name"],["payment_account_number","OPay account number"],["payment_bank","Bank name"]];
      area.innerHTML=`<h3>Website settings</h3><form id="settingsForm">${fields.map(([k,label])=>`<label>${label}<input name="${k}" value="${escapeHtml(values[k]||"")}"></label>`).join("")}<p>Checkout and fulfilment are locked off in the server.</p><button class="form-btn">Save settings</button></form>`;
      $("#settingsForm").onsubmit=async e=>{e.preventDefault();try{await api("/api/admin/settings",{method:"PATCH",body:JSON.stringify(Object.fromEntries(new FormData(e.target).entries()))});toast("Settings saved.");await loadSettings();}catch(err){toast(err.message);}};
    }
  }catch(e){area.innerHTML=`<p>${escapeHtml(e.message)}</p>`;}
}
async function loadProducts(){try{products=await api("/api/products");renderProducts(products);}catch(e){$("#productGrid").innerHTML=`<div class="empty-state">${escapeHtml(e.message)}</div>`;}}
async function loadSettings(){try{settings=await api("/api/settings");$("#accountName").textContent=settings.payment.accountName;$("#accountNumber").textContent=settings.payment.accountNumber;$("#bankName").textContent=settings.payment.bank;$("#whatsappLink").href=`https://wa.me/${settings.supportNumber}`;}catch(e){console.warn(e);}}
async function init(){
  $("#year").textContent=new Date().getFullYear();saveCart();await Promise.all([loadProducts(),loadSettings()]);
  try{user=(await api("/api/me")).user;updateAccountButton();}catch(e){}
  $("#productGrid").addEventListener("click",e=>{const b=e.target.closest("[data-add]");if(b)addToCart(b.dataset.add);});
  $("#searchInput").addEventListener("input",e=>{const q=e.target.value.toLowerCase();renderProducts(products.filter(p=>p.name.toLowerCase().includes(q)));});
  $("#cartBtn").onclick=cartView;$("#accountBtn").onclick=accountView;$("#footerAccount").onclick=accountView;
  $("#menuBtn").onclick=()=>openModal(`<h2 id="modalTitle">Explore Lagos Life Store</h2><div class="admin-panel"><a href="#packages" class="form-btn" id="menuPackages">Packages</a><a href="#how" class="form-btn" id="menuHow">How it works</a><a href="#support" class="form-btn" id="menuSupport">Customer support</a><button class="form-btn" id="menuAccount">My account</button></div>`);
  $("#modalContent").addEventListener("click",e=>{if(e.target.matches("#menuPackages,#menuHow,#menuSupport"))closeModal();if(e.target.matches("#menuAccount"))accountView();});
  $("#closeModal").onclick=closeModal;$("#modalBackdrop").addEventListener("click",e=>{if(e.target.id==="modalBackdrop")closeModal();});
  $("#copyAccount").onclick=async()=>{try{await navigator.clipboard.writeText($("#accountNumber").textContent);toast("OPay account number copied.");}catch(e){toast("Copy is unavailable in this browser. Please copy the number manually.");}};
}
document.addEventListener("DOMContentLoaded",init);
