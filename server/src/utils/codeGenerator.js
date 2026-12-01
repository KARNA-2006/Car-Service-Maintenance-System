const crypto = require('crypto');

function generateRef(prefix) {
  const year = new Date().getFullYear();
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${year}-${randomPart}`;
}

function roundCurrency(amount) {
  return Math.round((Number(amount) + Number.EPSILON) * 100) / 100;
}

module.exports = {
  generateRef,
  roundCurrency,
};
