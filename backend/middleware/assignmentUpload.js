
import multer from "multer";

const storage = multer.memoryStorage();

const uploadAssignmentFile = multer({
  storage,
  limits: {
    fileSize: 50 * 1024 * 1024,
    files: 1,
  },
  fileFilter: (req, file, callback) => {
    const allowedMimeTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/zip",
      "application/x-zip-compressed",
    ];

    if (!allowedMimeTypes.includes(file.mimetype)) {
      return callback(
        new Error("Only PDF, DOC, DOCX, and ZIP files are allowed."),
      );
    }

    callback(null, true);
  },
}).single("file");

export default uploadAssignmentFile;
