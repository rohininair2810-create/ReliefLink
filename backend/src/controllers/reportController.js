const asyncHandler = require('../utils/asyncHandler');
const reportService = require('../services/reportService');

const createReport = asyncHandler(async (req, res) => {
  const report = reportService.createReport(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Disaster report submitted successfully.',
    data: report,
  });
});

const getReports = asyncHandler(async (req, res) => {
  const reports = reportService.getReports(req.query, req.user);
  res.status(200).json({
    success: true,
    count: reports.length,
    data: reports,
  });
});

const getReportById = asyncHandler(async (req, res) => {
  const report = reportService.getReportById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: report,
  });
});

const updateReport = asyncHandler(async (req, res) => {
  const updated = reportService.updateReport(req.params.id, req.body, req.user);
  res.status(200).json({
    success: true,
    message: 'Disaster report updated.',
    data: updated,
  });
});

const addNote = asyncHandler(async (req, res) => {
  const updated = reportService.addReportNote(req.params.id, req.body.note, req.user);
  res.status(201).json({
    success: true,
    message: 'Authority note added.',
    data: updated,
  });
});

const deleteReport = asyncHandler(async (req, res) => {
  const removed = reportService.deleteReport(req.params.id, req.user);
  res.status(200).json({
    success: true,
    message: 'Disaster report deleted.',
    data: removed,
  });
});

module.exports = {
  createReport,
  getReports,
  getReportById,
  updateReport,
  addNote,
  deleteReport,
};
