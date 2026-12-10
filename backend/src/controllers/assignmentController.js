const asyncHandler = require('../utils/asyncHandler');
const assignmentService = require('../services/assignmentService');

const createAssignment = asyncHandler(async (req, res) => {
  const assignment = await assignmentService.createAssignment(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Volunteer assigned successfully.',
    data: assignment,
  });
});

const getAssignments = asyncHandler(async (req, res) => {
  const assignments = await assignmentService.getAssignments(req.query, req.user);
  res.status(200).json({
    success: true,
    count: assignments.length,
    data: assignments,
  });
});

const getAssignmentById = asyncHandler(async (req, res) => {
  const assignment = await assignmentService.getAssignmentById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: assignment,
  });
});

const updateAssignmentStatus = asyncHandler(async (req, res) => {
  const result = await assignmentService.updateAssignmentStatus(
    req.params.id,
    req.body,
    req.user
  );
  res.status(200).json({
    success: true,
    message: 'Assignment status updated.',
    data: result,
  });
});

module.exports = {
  createAssignment,
  getAssignments,
  getAssignmentById,
  updateAssignmentStatus,
};
