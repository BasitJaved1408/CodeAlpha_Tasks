const { sequelize, Product } = require('./database');

const products = [
  {
    name: 'Wireless Headphones',
    description: 'High quality noise-canceling wireless headphones.',
    price: 99.99,
    imageUrl: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=500&q=80'
  },
  {
    name: 'Mechanical Keyboard',
    description: 'RGB mechanical keyboard with cherry MX switches.',
    price: 149.50,
    imageUrl: 'https://images.unsplash.com/photo-1595225476474-87563907a212?w=500&q=80'
  },
  {
    name: 'Gaming Mouse',
    description: 'Ergonomic gaming mouse with adjustable DPI.',
    price: 59.99,
    imageUrl: 'https://images.unsplash.com/photo-1527814050087-1563f68d90fa?w=500&q=80'
  },
  {
    name: 'Curved Monitor',
    description: '27-inch 144Hz curved gaming monitor.',
    price: 299.00,
    imageUrl: 'https://images.unsplash.com/photo-1527443224154-c4a3942d3acf?w=500&q=80'
  }
];

async function seed() {
  await sequelize.sync({ force: true }); // Warning: This drops existing tables
  console.log('Database synced and cleared.');

  for (let p of products) {
    await Product.create(p);
  }
  
  console.log('Dummy products inserted.');
  process.exit();
}

seed();
