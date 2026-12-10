const bcrypt = require('bcrypt');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const { User, AuditLog } = require('../models');
const { createUserRecord, sanitizeUser } = require('../models/User.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { generateId } = require('../utils/idGenerator');
const { ROLES } = require('../config/roles');

function getArg(flag) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) {
    return process.argv[idx + 1];
  }
  return '';
}

async function run() {
  const name = (getArg('--name') || process.env.AUTHORITY_NAME || '').trim();
  const email = (getArg('--email') || process.env.AUTHORITY_EMAIL || '').trim().toLowerCase();
  const password = getArg('--password') || process.env.AUTHORITY_PASSWORD || '';
  const phone = (getArg('--phone') || process.env.AUTHORITY_PHONE || '').trim();
  const department = (
    getArg('--department') ||
    process.env.AUTHORITY_DEPARTMENT ||
    'District Disaster Management Authority'
  ).trim();
  const jurisdiction = (
    getArg('--jurisdiction') ||
    process.env.AUTHORITY_JURISDICTION ||
    'District Operations'
  ).trim();

  if (!name || !email || !password) {
    console.error(
      'Missing required inputs. Provide AUTHORITY_NAME, AUTHORITY_EMAIL, AUTHORITY_PASSWORD env vars or --name, --email, --password flags.'
    );
    process.exit(1);
  }

  if (password.length < 10) {
    console.error('Authority password must be at least 10 characters long.');
    process.exit(1);
  }

  if (['admin123', 'demo123', 'password123'].includes(password)) {
    console.error('Refusing to provision an authority account with a known default/demo password.');
    process.exit(1);
  }

  await connectDB();

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    console.log(
      `[ReliefLink Provision] Account with email '${email}' already exists (id=${existing.id}, role=${existing.role}). Preserving existing record.`
    );
    return;
  }

  const passwordHash = await bcrypt.hash(password, env.bcryptRounds);
  const newAuthority = createUserRecord({
    id: generateId('AUTH'),
    name,
    email,
    phone,
    passwordHash,
    role: ROLES.AUTHORITY,
    department,
    jurisdiction,
  });

  const created = await User.create(newAuthority);
  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Authority Account Provisioned',
      actorId: 'SYSTEM',
      actorName: 'CLI Provisioner',
      actorRole: 'authority',
      details: `Authority account provisioned for ${email}`,
      entityId: created.id,
      entityType: 'user',
    })
  );

  console.log('[ReliefLink Provision] Authority account created:', JSON.stringify(sanitizeUser(created), null, 2));
}

run()
  .then(async () => {
    await disconnectDB();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error('[ReliefLink Provision] Failed:', err.message);
    await disconnectDB().catch(() => {});
    process.exit(1);
  });
