import React, { useState } from 'react';
import {
  AlertTriangle,
  Search,
  Filter,
  CheckCircle,
  XCircle,
  Clock,
  Shield,
  Users,
  Package,
  Eye,
  Plus,
  Send,
  Sparkles,
  Layers,
  MapPin,
  Truck,
  Building2,
  Heart,
  Megaphone,
  BarChart3,
  FileSearch,
  LayoutDashboard,
  Map,
  Languages,
} from 'lucide-react';
import { apiRequest } from '../../services/api';
import { useAuth } from '../../store/AuthContext';
import { useAppState } from '../../store/AppContext';
import { PortalLayout } from '../../components/layout/PortalLayout';
import { DemoBanner, Modal, ConfirmModal } from '../../components/common/UIComponents';
import { SeverityBadge, IncidentStatusBadge, VerificationBadge } from '../../components/common/StatusBadges';
import type { Incident, SeverityLevel, VerificationStatus } from '../../types';

const SIDEBAR_ITEMS = [
  { label: 'Overview', to: '/authority/dashboard', icon: <LayoutDashboard size={18} /> },
  { label: 'Live Disaster Map', to: '/authority/map', icon: <Map size={18} /> },
  { label: 'Emergency Requests', to: '/authority/incidents', icon: <AlertTriangle size={18} /> },
  { label: 'Volunteer Management', to: '/authority/volunteers', icon: <Users size={18} /> },
  { label: 'Resource & Inventory', to: '/authority/inventory', icon: <Package size={18} /> },
  { label: 'Relief Distribution', to: '/authority/distribution', icon: <Truck size={18} /> },
  { label: 'NGOs & Relief Centres', to: '/authority/ngos', icon: <Building2 size={18} /> },
  { label: 'Donor Management', to: '/authority/donations', icon: <Heart size={18} /> },
  { label: 'Announcements', to: '/authority/announcements', icon: <Megaphone size={18} /> },
  { label: 'Reports & Analytics', to: '/authority/reports', icon: <BarChart3 size={18} /> },
  { label: 'Audit Logs', to: '/authority/audit', icon: <FileSearch size={18} /> },
];

export default function IncidentManagement() {
  const { currentUser } = useAuth();
  const { state, updateIncident, addIncidentNote, createAssignment } = useAppState();
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterSeverity, setFilterSeverity] = useState('all');
  const [filterVerification, setFilterVerification] = useState('all');
  const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);

  // Note entry
  const [newNote, setNewNote] = useState('');

  // Team assignment
  const [assignVolunteerId, setAssignVolunteerId] = useState('');

  // Translation state
  const [showTranslateReview, setShowTranslateReview] = useState(false);
  const [translateReviewText, setTranslateReviewText] = useState('');
  const [translating, setTranslating] = useState(false);
  const [translationResult, setTranslationResult] = useState<string | null>(null);
  const [translationError, setTranslationError] = useState<string | null>(null);

  const openIncidentModal = (inc: Incident) => {
    setSelectedIncident(inc);
    setShowTranslateReview(false);
    setTranslateReviewText(inc.description || '');
    setTranslationResult(null);
    setTranslationError(null);
  };

  const handleConfirmTranslate = async () => {
    if (!selectedIncident || !translateReviewText.trim()) return;
    setTranslating(true);
    setTranslationError(null);
    try {
      const res = await apiRequest<{ reportId: string; translation: string }>(
        `/reports/${selectedIncident.id}/translate`,
        {
          method: 'POST',
          body: { text: translateReviewText },
        }
      );
      setTranslationResult(res.translation);
      setShowTranslateReview(false);
    } catch (err: any) {
      setTranslationError(err?.message || 'Unable to translate report text.');
    } finally {
      setTranslating(false);
    }
  };

  const filteredIncidents = state.incidents.filter((inc) => {
    const matchesSearch =
      inc.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inc.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      inc.location.locality.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesSev = filterSeverity === 'all' || inc.priority === filterSeverity;
    const matchesVer = filterVerification === 'all' || inc.verificationStatus === filterVerification;
    return matchesSearch && matchesSev && matchesVer;
  });

  const handleVerify = async (status: VerificationStatus) => {
    if (!selectedIncident) return;
    setActionError(null);
    setBusy(true);
    try {
      const updated = await updateIncident(selectedIncident.id, {
        verificationStatus: status,
        status: status === 'verified' ? 'verified' : status === 'rejected' ? 'rejected' : selectedIncident.status,
      });
      setSelectedIncident(updated);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to update verification status.');
    } finally {
      setBusy(false);
    }
  };

  const handleAssignTeam = async () => {
    if (!selectedIncident) return;
    setActionError(null);
    setBusy(true);
    try {
      // Integration fix: create a real assignment, not just an incident label.
      const volunteer = state.volunteers.find((v) => v.id === assignVolunteerId);
      if (!volunteer) throw new Error('Select a registered volunteer.');
      const assignment = await createAssignment({
        incidentId: selectedIncident.id,
        volunteerId: volunteer.id,
        taskCategory: 'Incident Response',
        taskObjective: `Assess and coordinate relief for ${selectedIncident.title}`,
        area: selectedIncident.location.locality,
        urgency: selectedIncident.priority,
        safetyInstructions: 'Follow authority safety instructions and report hazards.',
      });
      setSelectedIncident({ ...selectedIncident, assignedTeam: volunteer.name, status: ['submitted', 'under_review', 'verified', 'resources_allocated'].includes(selectedIncident.status) ? 'dispatched' : selectedIncident.status });
      alert(`Assignment ${assignment.id} dispatched to ${volunteer.name}.`);
    } catch (err: any) {
      setActionError(err?.message || 'Failed to assign volunteer team.');
    } finally {
      setBusy(false);
    }
  };

  const handleAddNote = async () => {
    if (!selectedIncident || !newNote.trim()) return;
    setActionError(null);
    setBusy(true);
    try {
      const updated = await addIncidentNote(selectedIncident.id, newNote);
      setSelectedIncident(updated);
      setNewNote('');
    } catch (err: any) {
      setActionError(err?.message || 'Failed to add note.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PortalLayout sidebarItems={SIDEBAR_ITEMS} portalLabel="Authority Portal" portalColor="#172D40">
      <div className="max-w-7xl mx-auto space-y-6">
        <DemoBanner message="INCIDENT TRIAGE CONSOLE: Direct authority control to verify reports, review preliminary AI summaries, and deploy emergency teams." />

        {actionError && (
          <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
            {actionError}
          </div>
        )}

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-heading font-bold text-2xl text-[#172D40]">Emergency Request Management</h1>
            <p className="text-sm text-gray-500">
              Review, verify, and orchestrate relief response for all citizen disaster reports.
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-xl border border-gray-100 shadow-sm flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 text-gray-400" size={18} />
            <input
              type="text"
              placeholder="Search by ID, title, or locality..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="input-field pl-10"
            />
          </div>

          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-gray-500 font-medium">Severity:</span>
              <select
                value={filterSeverity}
                onChange={(e) => setFilterSeverity(e.target.value)}
                className="input-field py-1.5 text-xs w-32"
              >
                <option value="all">All Severities</option>
                <option value="critical">Critical</option>
                <option value="severe">Severe</option>
                <option value="moderate">Moderate</option>
                <option value="low">Low</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-gray-500 font-medium">Verification:</span>
              <select
                value={filterVerification}
                onChange={(e) => setFilterVerification(e.target.value)}
                className="input-field py-1.5 text-xs w-32"
              >
                <option value="all">All Statuses</option>
                <option value="verified">Verified</option>
                <option value="pending">Pending</option>
                <option value="rejected">Rejected</option>
              </select>
            </div>
          </div>
        </div>

        {/* Incidents Table */}
        <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-gray-700">
              <thead className="bg-gray-50 border-b border-gray-200 text-gray-500 uppercase text-[11px] font-semibold">
                <tr>
                  <th className="py-3 px-4">Incident ID</th>
                  <th className="py-3 px-4">Disaster Type</th>
                  <th className="py-3 px-4">Title & Locality</th>
                  <th className="py-3 px-4">Reported Severity</th>
                  <th className="py-3 px-4">Verification</th>
                  <th className="py-3 px-4">Assigned Team</th>
                  <th className="py-3 px-4">Workflow Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredIncidents.map((inc) => (
                  <tr key={inc.id} className="hover:bg-gray-50/50">
                    <td className="py-3 px-4 font-mono font-bold text-[#172D40]">{inc.id}</td>
                    <td className="py-3 px-4 font-semibold capitalize">{inc.disasterType}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-gray-800 line-clamp-1">{inc.title}</div>
                      <div className="text-gray-400 text-[11px] flex items-center gap-1">
                        <MapPin size={11} /> {inc.location.locality}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <SeverityBadge level={inc.priority} />
                    </td>
                    <td className="py-3 px-4">
                      <VerificationBadge status={inc.verificationStatus} />
                    </td>
                    <td className="py-3 px-4 text-gray-600">
                      {inc.assignedTeam ? (
                        <span className="font-semibold text-teal">{inc.assignedTeam}</span>
                      ) : (
                        <span className="text-gray-400 italic">Unassigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <IncidentStatusBadge status={inc.status} />
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => openIncidentModal(inc)}
                        className="btn-primary text-xs py-1 px-3"
                      >
                        Triage & Action
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Detailed Inspection & Action Modal */}
        {selectedIncident && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] overflow-y-auto p-6 md:p-8 space-y-6 shadow-2xl">
              <div className="flex items-start justify-between border-b pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-gray-400">{selectedIncident.id}</span>
                    <SeverityBadge level={selectedIncident.priority} />
                    <VerificationBadge status={selectedIncident.verificationStatus} />
                  </div>
                  <h2 className="font-heading font-extrabold text-2xl text-[#172D40] mt-1">
                    {selectedIncident.title}
                  </h2>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Filed at {new Date(selectedIncident.submittedAt).toLocaleString()} by Citizen ID: {selectedIncident.reportedBy}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedIncident(null)}
                  className="p-2 text-gray-400 hover:text-gray-600 rounded-lg hover:bg-gray-100"
                >
                  ✕
                </button>
              </div>

              {/* Location & Impact */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 space-y-2">
                  <div className="font-bold text-gray-700 uppercase tracking-wider text-[11px]">Location & Landmarks</div>
                  <div><strong>Address:</strong> {selectedIncident.location.address}</div>
                  <div><strong>Locality:</strong> {selectedIncident.location.locality}</div>
                  {selectedIncident.location.landmark && (
                    <div><strong>Landmark:</strong> {selectedIncident.location.landmark}</div>
                  )}
                  <p className="text-gray-600 pt-2 border-t">{selectedIncident.description}</p>
                  {selectedIncident.description?.trim() && (
                    <div className="pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setTranslateReviewText(selectedIncident.description || '');
                          setTranslationError(null);
                          setShowTranslateReview((prev) => !prev);
                        }}
                        className="btn-secondary text-xs py-1.5 px-3 inline-flex items-center gap-1.5"
                      >
                        <Languages size={14} className="text-teal" />
                        Translate to English
                      </button>
                    </div>
                  )}
                </div>

                <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 space-y-2">
                  <div className="font-bold text-gray-700 uppercase tracking-wider text-[11px]">Reported Casualty & Danger</div>
                  <div className="flex justify-between border-b pb-1">
                    <span className="text-gray-600">Immediate Life Threat:</span>
                    <strong className="text-red-600">{selectedIncident.impactAssessment.lifeThreatening} persons</strong>
                  </div>
                  <div className="flex justify-between border-b pb-1">
                    <span className="text-gray-600">Injured Requiring Aid:</span>
                    <strong className="text-amber-600">{selectedIncident.impactAssessment.injured} persons</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-gray-600">Evacuation Needed:</span>
                    <strong className="text-teal">{selectedIncident.impactAssessment.evacuation} persons</strong>
                  </div>
                </div>
              </div>

              {/* Translation Review & Result */}
              {(showTranslateReview || translationResult || translationError) && (
                <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 text-xs">
                  {showTranslateReview && (
                    <div className="space-y-2">
                      <div className="font-bold text-[#172D40] flex items-center gap-1.5">
                        <Languages size={15} className="text-teal" />
                        Review Text Before Translation
                      </div>
                      <p className="text-gray-500">
                        Only the description below will be sent to AI translation. Remove any identifying details before confirming.
                      </p>
                      <textarea
                        rows={3}
                        maxLength={4000}
                        value={translateReviewText}
                        onChange={(e) => setTranslateReviewText(e.target.value)}
                        className="input-field text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setShowTranslateReview(false)}
                          disabled={translating}
                          className="btn-secondary text-xs"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={handleConfirmTranslate}
                          disabled={translating || !translateReviewText.trim()}
                          className="btn-primary text-xs"
                        >
                          {translating ? 'Translating…' : 'Confirm & Translate'}
                        </button>
                      </div>
                    </div>
                  )}

                  {translationError && (
                    <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-red-700">
                      {translationError}
                    </div>
                  )}

                  {translationResult && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                      <div className="bg-gray-50 p-3 rounded-lg border border-gray-200 space-y-1">
                        <div className="font-bold text-gray-600 uppercase text-[10px]">Original Description</div>
                        <p className="text-gray-800 whitespace-pre-wrap">{selectedIncident.description}</p>
                      </div>
                      <div className="bg-teal/5 p-3 rounded-lg border border-teal/20 space-y-1">
                        <div className="font-bold text-teal uppercase text-[10px]">AI translation</div>
                        <p className="text-[#172D40] whitespace-pre-wrap">{translationResult}</p>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Preliminary AI Assessment Panel */}
              {selectedIncident.aiAssessment && (
                <div className="bg-gradient-to-r from-blue-50 to-indigo-50 border border-blue-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-heading font-bold text-sm text-blue-900">
                      <Sparkles size={18} className="text-blue-600" />
                      Preliminary AI Incident Assessment
                    </div>
                    <span className="text-xs bg-blue-200/70 text-blue-900 font-bold px-2 py-0.5 rounded">
                      Confidence: {selectedIncident.aiAssessment.confidence.toUpperCase()}
                    </span>
                  </div>

                  <p className="text-xs text-blue-900 leading-relaxed font-medium">
                    {selectedIncident.aiAssessment.recommendedAction}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs pt-2 border-t border-blue-200">
                    <div>
                      <span className="text-blue-800 font-bold block mb-1">Key Signals Identified:</span>
                      <ul className="list-disc pl-4 space-y-0.5 text-blue-700">
                        {selectedIncident.aiAssessment.reasons.map((r, i) => (
                          <li key={i}>{r}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <span className="text-blue-800 font-bold block mb-1">Pending Missing Info:</span>
                      <ul className="list-disc pl-4 space-y-0.5 text-blue-700">
                        {selectedIncident.aiAssessment.missingInfo.map((m, i) => (
                          <li key={i}>{m}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="text-[11px] text-blue-600 italic">
                    {selectedIncident.aiAssessment.disclaimer}
                  </div>
                </div>
              )}

              {/* Resource Requirements List */}
              <div className="space-y-3">
                <h3 className="font-heading font-bold text-sm text-[#172D40] uppercase tracking-wider">
                  Requested Supplies & Relief Items ({selectedIncident.resources.length})
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {selectedIncident.resources.map((r) => (
                    <div key={r.id} className="p-3 bg-gray-50 border border-gray-200 rounded-lg text-xs space-y-1">
                      <div className="font-bold text-gray-800">{r.itemName}</div>
                      <div className="text-gray-500">Requested: <strong>{r.requested} {r.unit}</strong></div>
                      <div className="text-teal font-semibold">Delivered: {r.delivered} / {r.requested}</div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Actions Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 border-t pt-5">
                {/* Verification Control */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-gray-700 uppercase">Field Verification Action</div>
                  <div className="flex gap-2">
                    {selectedIncident.verificationStatus === 'verified' ? (
                      <div className="bg-emerald-50 text-emerald-900 border border-emerald-300 font-bold text-xs py-2 px-3 rounded-lg text-center flex-1 flex items-center justify-center gap-1.5">
                        <CheckCircle size={15} className="text-emerald-700" />
                        <span>Incident Verified ✓</span>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleVerify('verified')}
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs py-2 px-3 rounded-lg flex-1 flex items-center justify-center gap-1.5 shadow-sm transition-all"
                      >
                        <CheckCircle size={15} className="text-white" />
                        <span>Verify Incident</span>
                      </button>
                    )}
                    <button
                      onClick={() => handleVerify('pending')}
                      className="bg-amber hover:opacity-90 text-white font-bold text-xs py-2 px-3 rounded-lg flex-1 flex items-center justify-center gap-1.5 shadow-sm transition-all"
                    >
                      Request Check
                    </button>
                    <button
                      onClick={() => handleVerify('rejected')}
                      className="btn-secondary text-xs text-red-600 flex-1 justify-center font-bold hover:bg-red-50 hover:border-red-300"
                    >
                      Reject
                    </button>
                  </div>
                </div>

                {/* Team Deployment */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-gray-700 uppercase">Deploy Volunteer Team</div>
                  <div className="flex gap-2">
                    <select
                      value={assignVolunteerId}
                      onChange={(e) => setAssignVolunteerId(e.target.value)}
                      className="input-field text-xs flex-1 py-1.5"
                    >
                      <option value="">Select volunteer</option>
                      {state.volunteers.map((v) => (
                        <option key={v.id} value={v.id}>{v.name} ({v.email})</option>
                      ))}
                    </select>
                    <button
                      onClick={handleAssignTeam}
                      disabled={busy || !assignVolunteerId}
                      className="btn-primary text-xs"
                    >
                      Assign
                    </button>
                  </div>
                </div>
              </div>

              {/* Authority Notes */}
              <div className="border-t pt-4 space-y-3">
                <div className="text-xs font-bold text-gray-700 uppercase">Authority Log Notes</div>
                <div className="space-y-2 max-h-32 overflow-y-auto">
                  {selectedIncident.notes?.map((n) => (
                    <div key={n.id} className="p-2.5 bg-gray-50 rounded border text-xs">
                      <div className="flex justify-between font-semibold text-gray-800">
                        <span>{n.authorName}</span>
                        <span className="text-gray-400 font-mono text-[10px]">
                          {new Date(n.createdAt).toLocaleTimeString()}
                        </span>
                      </div>
                      <p className="text-gray-600 mt-0.5">{n.note}</p>
                    </div>
                  ))}
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Add operational directive or on-ground note..."
                    value={newNote}
                    onChange={(e) => setNewNote(e.target.value)}
                    className="input-field text-xs flex-1"
                  />
                  <button
                    onClick={handleAddNote}
                    className="btn-secondary text-xs"
                  >
                    Add Note
                  </button>
                </div>
              </div>

              <div className="flex justify-end pt-2">
                <button
                  onClick={() => setSelectedIncident(null)}
                  className="btn-secondary text-xs px-6"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </PortalLayout>
  );
}
