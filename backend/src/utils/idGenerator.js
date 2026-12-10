let sequence = 100;

function nextSequence() {
  sequence += 1;
  return sequence;
}

function generateId(prefix) {
  const seq = nextSequence();
  const suffix = Date.now().toString().slice(-4);
  return `${prefix}-${seq}${suffix}`;
}

module.exports = {
  generateId,
};
