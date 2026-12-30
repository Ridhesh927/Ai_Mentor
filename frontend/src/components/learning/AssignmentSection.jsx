
import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "../../lib/api";
import toast from "react-hot-toast";

const AssignmentSection = ({ courseId }) => {
  const [assignments, setAssignments] = useState([]);
  const [submissions, setSubmissions] = useState({});
  const [forms, setForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(null);

 
  const loadAssignments = useCallback(async (signal) => {
    try {
      setLoading(true);

      const response = await apiFetch(
       `/api/courses/${courseId}/assignments`,
        { signal }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Failed to load assignments.");
      }

      const items = data.assignments || [];
      setAssignments(items);
      const results = await Promise.all(
  items.map(async (assignment) => {
    const result = await apiFetch(
      `/api/courses/${courseId}/assignments/${assignment.id}/my-submissions`,
      { signal }
    );

    const body = await result.json();

    if (!result.ok) {
      throw new Error(body.message || "Failed to load submissions.");
    }

    return [assignment.id, body.submissions || []];
  })
);
     

         
      if (!signal.aborted) {
        setSubmissions(Object.fromEntries(results));
      }
    } catch (error) {
      if (error.name !== "AbortError" && !signal.aborted) {
        toast.error(error.message || "Unable to load assignments.");
      }
    } finally {
      if (!signal.aborted) {
        setLoading(false);
      }
    }
  }, [courseId]);

  useEffect(() => {
    const controller = new AbortController();

    loadAssignments(controller.signal);

    return () => controller.abort();
  }, [loadAssignments]);


  const updateForm = (assignmentId, field, value) => {
    setForms((previous) => ({
      ...previous,
      [assignmentId]: {
        ...previous[assignmentId],
        [field]: value,
      },
    }));
  };

  const handleSubmit = async (assignment) => {
    const form = forms[assignment.id] || {};
    const file = form.file;
    const link = form.link?.trim();

    if (file && link) {
      toast.error("Submit either a file or a link, not both.");
      return;
    }

    if (!file && !link) {
      toast.error("Choose a file or enter a submission link.");
      return;
    }

    const body = new FormData();

    if (file) {
      body.append("file", file);
    } else {
      body.append("assetUrl", link);
    }

    try {
      setSubmitting(assignment.id);

      const response = await apiFetch(
        `/api/courses/${courseId}/assignments/${assignment.id}/submissions`,
        {
          method: "POST",
          body,
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.message || "Submission failed.");
      }

      toast.success(data.message || "Assignment submitted successfully.");

      setForms((previous) => ({
        ...previous,
        [assignment.id]: { file: null, link: "" },
      }));

      await loadAssignments(new AbortController().signal);
    } catch (error) {
      toast.error(error.message || "Unable to submit assignment.");
    } finally {
      setSubmitting(null);
    }
  };

  if (loading) {
    return (
      <section className="assignment-section">
        <h2>Assignments</h2>
        <p>Loading assignments...</p>
      </section>
    );
  }

  return (
    <section className="assignment-section">
      <h2>Course Assignments</h2>

      {assignments.length === 0 ? (
        <p>No assignments available for this course yet.</p>
      ) : (
        assignments.map((assignment) => {
          const history = submissions[assignment.id] || [];
          const latest = history[0];
          const form = forms[assignment.id] || {};

          const deadlinePassed =
            assignment.dueAt &&
            new Date() > new Date(assignment.dueAt);

          const canSubmit =
            !deadlinePassed &&
            (!latest || latest.status === "revision_requested");

          return (
            <article
              className="assignment-card"
              key={assignment.id}
            >
              <h3>{assignment.title}</h3>

              <p>{assignment.description}</p>

              <p>
                <strong>Deadline:</strong>{" "}
                {assignment.dueAt
                  ? new Date(assignment.dueAt).toLocaleString()
                  : "No deadline"}
              </p>

              <p>
                <strong>Allowed files:</strong>{" "}
                {(assignment.allowedFileTypes || []).join(", ")}
              </p>

              <p>
                <strong>Maximum size:</strong>{" "}
                {assignment.maxFileSizeMB} MB
              </p>

              {latest && (
                <div className="assignment-status">
                  <p>
                    <strong>Submission status:</strong>{" "}
                    {latest.status.replaceAll("_", " ")}
                  </p>

                  {latest.feedback && (
                    <p>
                      <strong>Instructor feedback:</strong>{" "}
                      {latest.feedback}
                    </p>
                  )}

                  <a
                    href={latest.assetUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    View submitted work
                  </a>
                </div>
              )}

              {history.length > 1 && (
                <p>{history.length} submission attempts recorded.</p>
              )}

              {canSubmit ? (
                <div className="assignment-form">
                  <label>
                    Upload file

                    <input
                      type="file"
                      accept={(assignment.allowedFileTypes || [])
                        .map((type) => `.${type}`)
                        .join(",")}
                      onChange={(event) =>
                        updateForm(
                          assignment.id,
                          "file",
                          event.target.files?.[0] || null
                        )
                      }
                    />
                  </label>

                  <p>Or submit a project URL:</p>

                  <input
                    type="url"
                    placeholder="https://example.com/your-project"
                    value={form.link || ""}
                    onChange={(event) =>
                      updateForm(
                        assignment.id,
                        "link",
                        event.target.value
                      )
                    }
                  />

                  <button
                    type="button"
                    disabled={submitting === assignment.id}
                    onClick={() => handleSubmit(assignment)}
                  >
                    {submitting === assignment.id
                      ? "Submitting..."
                      : latest
                        ? "Resubmit Assignment"
                        : "Submit Assignment"}
                  </button>
                </div>
              ) : (
                <p>
                  {deadlinePassed
                    ? "Submission deadline has passed."
                    : "Your assignment has already been submitted."}
                </p>
              )}
            </article>
          );
        })
      )}
    </section>
  );
};

export default AssignmentSection;
