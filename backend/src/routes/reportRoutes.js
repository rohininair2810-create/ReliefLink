const express = require('express');
const multer = require('multer');
const reportController = require('../controllers/reportController');
const { authenticate, optionalAuthenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const {
  reportSubmissionLimiter,
  translationLimiter,
  audioTranscriptionLimiter,
} = require('../middleware/rateLimitMiddleware');
const { isAllowedAudioMimeType } = require('../services/generativeTriage');
const {
  validateBody,
  isNonEmptyString,
  isPositiveNumber,
} = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const { DISASTER_TYPES, SEVERITY_LEVELS } = require('../models/DisasterReport.model');
const { RESOURCE_CATEGORIES } = require('../models/AssistanceRequest.model');
const ApiError = require('../utils/ApiError');

const router = express.Router();

function validateCreateReport(body) {
  const errors = [];
  if (!isNonEmptyString(body.disasterType) || !DISASTER_TYPES.includes(body.disasterType)) {
    errors.push(`disasterType must be one of: ${DISASTER_TYPES.join(', ')}`);
  }
  if (
    !body.location ||
    !isNonEmptyString(body.location.address) ||
    !isNonEmptyString(body.location.locality)
  ) {
    errors.push('Location address and locality are required.');
  } else {
    if (body.location.address.trim().length > 300) {
      errors.push('Location address must be 300 characters or fewer.');
    }
    if (body.location.locality.trim().length > 120) {
      errors.push('Location locality must be 120 characters or fewer.');
    }
    if (body.location.lat !== undefined && body.location.lat !== null) {
      if (
        typeof body.location.lat !== 'number' ||
        !Number.isFinite(body.location.lat) ||
        body.location.lat < -90 ||
        body.location.lat > 90
      ) {
        errors.push('location.lat must be a valid latitude between -90 and 90.');
      }
    }
    if (body.location.lng !== undefined && body.location.lng !== null) {
      if (
        typeof body.location.lng !== 'number' ||
        !Number.isFinite(body.location.lng) ||
        body.location.lng < -180 ||
        body.location.lng > 180
      ) {
        errors.push('location.lng must be a valid longitude between -180 and 180.');
      }
    }
  }

  if (body.priority !== undefined && !SEVERITY_LEVELS.includes(body.priority)) {
    errors.push(`priority must be one of: ${SEVERITY_LEVELS.join(', ')}`);
  }

  if (body.resources !== undefined) {
    if (!Array.isArray(body.resources)) {
      errors.push('resources must be an array.');
    } else if (body.resources.length > 20) {
      errors.push('At most 20 resource items can be included in a single report.');
    } else {
      body.resources.forEach((r, idx) => {
        if (!r || !isNonEmptyString(r.itemName)) {
          errors.push(`resources[${idx}].itemName is required.`);
        }
        if (!r || !isNonEmptyString(r.category) || !RESOURCE_CATEGORIES.includes(r.category)) {
          errors.push(`resources[${idx}].category is invalid.`);
        }
        if (!r || !isPositiveNumber(Number(r.quantity ?? r.requested))) {
          errors.push(`resources[${idx}].quantity must be a positive number.`);
        }
      });
    }
  }

  if (body.evidence !== undefined) {
    if (!Array.isArray(body.evidence) || body.evidence.length > 10) {
      errors.push('evidence must be an array of at most 10 items.');
    } else if (body.evidence.some((item) => typeof item !== 'string' || item.trim().length > 500)) {
      errors.push('Each evidence entry must be a string of 500 characters or fewer.');
    }
  }

  return errors;
}

function validateNote(body) {
  const errors = [];
  if (!isNonEmptyString(body.note)) errors.push('Note text is required.');
  return errors;
}

function authorizeOptionalReportSubmitter(req, _res, next) {
  if (!req.user) return next();
  if (![ROLES.VICTIM, ROLES.AUTHORITY].includes(req.user.role)) {
    return next(
      new ApiError(
        403,
        `Access denied. Role '${req.user.role}' is not permitted to submit incident reports while signed into this portal.`
      )
    );
  }
  return next();
}

const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024, // 10 MB max
    files: 1,
  },
  fileFilter(_req, file, cb) {
    if (!isAllowedAudioMimeType(file.mimetype)) {
      return cb(new ApiError(400, `Unsupported audio MIME type: ${file.mimetype}`));
    }
    return cb(null, true);
  },
});

// Public guest + authenticated audio transcription
router.post(
  '/transcribe-audio',
  audioTranscriptionLimiter,
  audioUpload.single('audio'),
  reportController.transcribeAudio
);

// Public guest + authenticated victim/authority emergency report submission
router.post(
  '/',
  reportSubmissionLimiter,
  optionalAuthenticate,
  authorizeOptionalReportSubmitter,
  validateBody(validateCreateReport),
  reportController.createReport
);

// All read, update, note, and delete report routes remain authenticated
router.use(authenticate);

router.get(
  '/',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  reportController.getReports
);

router.get(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  reportController.getReportById
);

router.put(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  reportController.updateReport
);

router.patch(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  reportController.updateReport
);

router.post(
  '/:id/notes',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateNote),
  reportController.addNote
);

router.post(
  '/:id/translate',
  authorizeRoles(ROLES.AUTHORITY),
  translationLimiter,
  reportController.translateReport
);

router.delete(
  '/:id',
  authorizeRoles(ROLES.AUTHORITY),
  reportController.deleteReport
);

module.exports = router;
