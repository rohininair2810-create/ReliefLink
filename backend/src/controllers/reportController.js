const asyncHandler = require('../utils/asyncHandler');
const reportService = require('../services/reportService');
const { translateReportText, transcribeAudioBuffer } = require('../services/generativeTriage');
const ApiError = require('../utils/ApiError');

const createReport = asyncHandler(async (req, res) => {
  const report = await reportService.createReport(req.body, req.user || null);
  res.status(201).json({
    success: true,
    message: 'Disaster report submitted successfully.',
    referenceId: report.id,
    data: report,
  });
});

const getReports = asyncHandler(async (req, res) => {
  const reports = await reportService.getReports(req.query, req.user);
  res.status(200).json({
    success: true,
    count: reports.length,
    data: reports,
  });
});

const getReportById = asyncHandler(async (req, res) => {
  const report = await reportService.getReportById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: report,
  });
});

const updateReport = asyncHandler(async (req, res) => {
  const updated = await reportService.updateReport(req.params.id, req.body, req.user);
  res.status(200).json({
    success: true,
    message: 'Disaster report updated.',
    data: updated,
  });
});

const addNote = asyncHandler(async (req, res) => {
  const updated = await reportService.addReportNote(req.params.id, req.body.note, req.user);
  res.status(201).json({
    success: true,
    message: 'Authority note added.',
    data: updated,
  });
});

const deleteReport = asyncHandler(async (req, res) => {
  const removed = await reportService.deleteReport(req.params.id, req.user);
  res.status(200).json({
    success: true,
    message: 'Disaster report deleted.',
    data: removed,
  });
});

const translateReport = asyncHandler(async (req, res) => {
  const report = await reportService.getReportById(req.params.id, req.user);
  const textToTranslate =
    typeof req.body?.text === 'string' && req.body.text.trim()
      ? req.body.text
      : report.description;

  const translation = await translateReportText(textToTranslate);
  res.status(200).json({
    success: true,
    data: {
      reportId: report.id,
      translation,
    },
  });
});

const transcribeAudio = asyncHandler(async (req, res) => {
  if (!req.file) {
    throw new ApiError(400, 'An audio file is required.');
  }

  if (req.body?.durationSeconds !== undefined && req.body.durationSeconds !== '') {
    const duration = Number(req.body.durationSeconds);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 60) {
      throw new ApiError(400, 'Audio duration must be between 1 and 60 seconds.');
    }
  }

  const transcript = await transcribeAudioBuffer({
    buffer: req.file.buffer,
    mimeType: req.file.mimetype,
  });

  res.status(200).json({
    success: true,
    data: {
      transcript,
    },
  });
});

module.exports = {
  createReport,
  getReports,
  getReportById,
  updateReport,
  addNote,
  deleteReport,
  translateReport,
  transcribeAudio,
};
