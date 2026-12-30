
import { useCallback, useEffect, useState } from "react";
import { CheckCircle, RefreshCw, FileText, ExternalLink } from "lucide-react";
import { callApi } from "../utils/api";
import { useToast } from "../context/ToastContext";

const reviewStatuses = [
  { value: "accepted", label: "Accept" },
  { value: "revision_requested", label: "Request revision" },
  { value: "rejected", label: "Reject" },
];

export default function AssignmentReviewPanel({ courseId }) {
  const { showToast } = useToast();
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState({});
  const [feedback, setFeedback] = useState({});
  const [reviewStatus, setReviewStatus] = useState({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);
  const [error, setError] = useState("");

  const fetchAssignments = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await callApi(`/courses/admin/${courseId}/assignments`);
      const list = Array.isArray(data?.assignments) ? data.assignments : [];
      setAssignments(list);

      const results = await Promise.all(
        list.map(async (assignment) => {
          const response = await callApi(
            `/courses/admin/${courseId}/assignments/${assignment.id}/submissions`,
          );
          return [assignment.id, response?.submissions || []];
        }),
      );

      setSubmissions(Object.fromEntries(results));
    } catch (err) {
      setError(err?.message || "Failed to load assignment submissions.");
    } finally {
      setLoading(false);
    }
  }, [courseId]);

  useEffect(() => {
    fetchAssignments();
  }, [fetchAssignments]);

  const handleReview = async (assignmentId, submissionId) => {
    const status = reviewStatus[submissionId] || "accepted";
    const reviewFeedback = feedback[submissionId] || "";

    setSavingId(submissionId);

    try {
      await callApi(
        `/courses/admin/${courseId}/assignments/${assignmentId}/submissions/${submissionId}/review`,
        {
          method: "PUT",
          body: JSON.stringify({
            status,
            feedback: reviewFeedback,
          }),
        },
      );

      showToast("Submission reviewed successfully.", "success");
      await fetchAssignments();
    } catch (err) {
      showToast(err?.message || "Failed to review submission.", "error");
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-main">
            Assignment Reviews
          </h2>
          <p className="text-sm text-muted">
            Review learner submissions and provide feedback.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchAssignments}
          disabled={loading}
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-main hover:bg-canvas-alt disabled:opacity-50"
        >
          <RefreshCw className="h-4 w-4" />
          Refresh
        </button>
      </div>

      {loading && (
        <p className="text-sm text-muted">Loading assignments...</p>
      )}

      {error && (
        <div className="rounded-lg border border-red-300 p-4 text-sm text-red-600">
          {error}
          <button
            type="button"
            onClick={fetchAssignments}
            className="ml-2 underline"
          >
            Try again
          </button>
        </div>
      )}

      {!loading && !error && assignments.length === 0 && (
        <div className="rounded-xl border border-border bg-canvas-alt p-6 text-center">
          <FileText className="mx-auto mb-2 h-8 w-8 text-muted" />
          <p className="text-sm text-muted">
            No assignments have been created for this course yet.
          </p>
        </div>
      )}

      {!loading &&
        assignments.map((assignment) => (
          <div
            key={assignment.id}
            className="space-y-4 rounded-xl border border-border bg-white p-5 dark:bg-slate-900"
          >
            <div>
              <h3 className="font-semibold text-main">{assignment.title}</h3>
              <p className="mt-1 whitespace-pre-line text-sm text-muted">
                {assignment.description}
              </p>
              {assignment.dueAt && (
                <p className="mt-2 text-xs text-muted">
                  Due: {new Date(assignment.dueAt).toLocaleString()}
                </p>
              )}
            </div>

            {(submissions[assignment.id] || []).length === 0 ? (
              <p className="text-sm text-muted">No submissions yet.</p>
            ) : (
              submissions[assignment.id].map((submission) => (
                <div
                  key={submission.id}
                  className="space-y-3 rounded-lg border border-border bg-canvas-alt p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-medium text-main">
                        {submission.learner?.name || "Learner"}
                      </p>
                      <p className="text-xs text-muted">
                        {submission.learner?.email || ""}
                      </p>
                      <p className="mt-1 text-xs text-muted">
                        Submitted:{" "}
                        {submission.submittedAt
                          ? new Date(submission.submittedAt).toLocaleString()
                          : "—"}
                      </p>
                    </div>

                    <span className="rounded-full border border-border px-2.5 py-1 text-xs text-main">
                      {submission.status?.replaceAll("_", " ")}
                    </span>
                  </div>

                  <a
                    href={submission.assetUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-2 text-sm text-emerald-600 hover:underline"
                  >
                    <ExternalLink className="h-4 w-4" />
                    {submission.assetType === "file"
                      ? "Open submitted file"
                      : "Open submitted link"}
                  </a>

                  {submission.feedback && (
                    <p className="text-sm text-muted">
                      Previous feedback: {submission.feedback}
                    </p>
                  )}

                  {submission.status === "submitted" && (
                    <div className="space-y-3 border-t border-border pt-3">
                      <label className="block text-sm font-medium text-main">
                        Review decision
                        <select
                          value={reviewStatus[submission.id] || "accepted"}
                          onChange={(event) =>
                            setReviewStatus((previous) => ({
                              ...previous,
                              [submission.id]: event.target.value,
                            }))
                          }
                          className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-main dark:bg-slate-800"
                        >
                          {reviewStatuses.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label}
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="block text-sm font-medium text-main">
                        Feedback
                        <textarea
                          rows={3}
                          value={feedback[submission.id] || ""}
                          onChange={(event) =>
                            setFeedback((previous) => ({
                              ...previous,
                              [submission.id]: event.target.value,
                            }))
                          }
                          placeholder="Write feedback for the learner..."
                          className="mt-1 w-full rounded-lg border border-border bg-white px-3 py-2 text-sm text-main dark:bg-slate-800"
                        />
                      </label>

                      <button
                        type="button"
                        disabled={savingId === submission.id}
                        onClick={() =>
                          handleReview(assignment.id, submission.id)
                        }
                        className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                      >
                        <CheckCircle className="h-4 w-4" />
                        {savingId === submission.id
                          ? "Saving..."
                          : "Submit review"}
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        ))}
    </section>
  );
}
