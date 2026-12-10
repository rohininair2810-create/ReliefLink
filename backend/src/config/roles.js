const ROLES = Object.freeze({
  VICTIM: 'victim',
  VOLUNTEER: 'volunteer',
  AUTHORITY: 'authority',
  DONOR: 'donor',
});

const ALL_ROLES = Object.values(ROLES);
const SELF_REGISTER_ROLES = [ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.DONOR];

module.exports = {
  ROLES,
  ALL_ROLES,
  SELF_REGISTER_ROLES,
};
