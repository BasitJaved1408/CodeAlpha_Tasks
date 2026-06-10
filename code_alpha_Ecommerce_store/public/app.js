document.addEventListener('DOMContentLoaded', () => {
  // DOM Elements
  const productList = document.getElementById('product-list');
  const cartModal = document.getElementById('cart-modal');
  const authModal = document.getElementById('auth-modal');
  const navCart = document.getElementById('nav-cart');
  const navLogin = document.getElementById('nav-login');
  const navLogout = document.getElementById('nav-logout');
  const cartCount = document.getElementById('cart-count');
  const cartItemsContainer = document.getElementById('cart-items');
  const cartTotal = document.getElementById('cart-total');
  const toastEl = document.getElementById('toast');
  const authForm = document.getElementById('auth-form');

  // State
  let cart = [];
  let isLoginMode = true;
  let currentUser = localStorage.getItem('username');
  let token = localStorage.getItem('token');

  // Initialization
  checkAuth();
  fetchProducts();

  // Toast Notification
  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('show');
    setTimeout(() => toastEl.classList.remove('show'), 3000);
  }

  // Auth Functions
  function checkAuth() {
    if (token) {
      navLogin.style.display = 'none';
      navLogout.style.display = 'block';
    } else {
      navLogin.style.display = 'block';
      navLogout.style.display = 'none';
    }
  }

  navLogout.addEventListener('click', (e) => {
    e.preventDefault();
    localStorage.removeItem('token');
    localStorage.removeItem('username');
    token = null;
    currentUser = null;
    checkAuth();
    showToast('Logged out successfully');
  });

  navLogin.addEventListener('click', (e) => {
    e.preventDefault();
    authModal.classList.add('active');
  });

  document.getElementById('close-auth').addEventListener('click', () => {
    authModal.classList.remove('active');
  });

  document.getElementById('switch-to-register').addEventListener('click', (e) => {
    e.preventDefault();
    isLoginMode = !isLoginMode;
    document.getElementById('auth-title').textContent = isLoginMode ? 'Login' : 'Register';
    document.getElementById('auth-submit').textContent = isLoginMode ? 'Login' : 'Register';
    e.target.textContent = isLoginMode ? 'Register here' : 'Login here';
  });

  authForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = document.getElementById('username').value;
    const password = document.getElementById('password').value;
    const endpoint = isLoginMode ? '/api/login' : '/api/register';

    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      const data = await res.json();

      if (res.ok) {
        if (isLoginMode) {
          localStorage.setItem('token', data.token);
          localStorage.setItem('username', data.username);
          token = data.token;
          currentUser = data.username;
          checkAuth();
          authModal.classList.remove('active');
          showToast('Welcome back, ' + username);
        } else {
          showToast('Registration successful! Please login.');
          document.getElementById('switch-to-register').click(); // Switch to login
        }
        authForm.reset();
      } else {
        showToast(data.error || 'Authentication failed');
      }
    } catch (err) {
      showToast('Network error');
    }
  });

  // Product Functions
  async function fetchProducts() {
    try {
      const res = await fetch('/api/products');
      const products = await res.json();
      renderProducts(products);
    } catch (err) {
      console.error('Error fetching products:', err);
    }
  }

  function renderProducts(products) {
    productList.innerHTML = products.map(product => `
      <div class="product-card">
        <div class="product-img-wrapper">
          <img src="${product.imageUrl || 'https://via.placeholder.com/300'}" alt="${product.name}">
        </div>
        <div class="product-info">
          <h3 class="product-title">${product.name}</h3>
          <p class="product-desc">${product.description}</p>
          <div class="product-footer">
            <span class="product-price">$${product.price.toFixed(2)}</span>
            <button class="btn-primary" onclick="addToCart(${product.id}, '${product.name}', ${product.price})">
              Add to Cart
            </button>
          </div>
        </div>
      </div>
    `).join('');
  }

  // Cart Functions
  window.addToCart = function(id, name, price) {
    const existing = cart.find(item => item.id === id);
    if (existing) {
      existing.quantity += 1;
    } else {
      cart.push({ id, name, price, quantity: 1 });
    }
    updateCartUI();
    showToast(`${name} added to cart!`);
  };

  function updateCartUI() {
    const count = cart.reduce((sum, item) => sum + item.quantity, 0);
    cartCount.textContent = count;

    cartItemsContainer.innerHTML = cart.map(item => `
      <div class="cart-item">
        <div>
          <h4>${item.name}</h4>
          <small>$${item.price.toFixed(2)} x ${item.quantity}</small>
        </div>
        <strong>$${(item.price * item.quantity).toFixed(2)}</strong>
      </div>
    `).join('');

    const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
    cartTotal.textContent = total.toFixed(2);
  }

  navCart.addEventListener('click', (e) => {
    e.preventDefault();
    cartModal.classList.add('active');
  });

  document.getElementById('close-cart').addEventListener('click', () => {
    cartModal.classList.remove('active');
  });

  // Checkout
  document.getElementById('checkout-btn').addEventListener('click', async () => {
    if (cart.length === 0) return showToast('Cart is empty!');
    if (!token) {
      cartModal.classList.remove('active');
      authModal.classList.add('active');
      return showToast('Please login to checkout');
    }

    const items = cart.map(item => ({ productId: item.id, quantity: item.quantity, price: item.price }));
    const totalAmount = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);

    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ items, totalAmount })
      });
      const data = await res.json();

      if (res.ok) {
        cart = [];
        updateCartUI();
        cartModal.classList.remove('active');
        showToast('Order placed successfully!');
      } else {
        showToast(data.error || 'Failed to place order');
      }
    } catch (err) {
      showToast('Network error during checkout');
    }
  });

});
