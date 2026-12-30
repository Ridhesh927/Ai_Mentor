
import { v2 as cloudinary } from "cloudinary";
import { Readable } from "node:stream";

const uploadAssignmentToCloudinary = (file) => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "assignments",
        resource_type: "raw",
        use_filename: false,
        unique_filename: true,
      },
      (error, result) => {
        if (error) {
          return reject(error);
        }

        resolve(result);
      },
    );

    Readable.from(file.buffer).pipe(uploadStream);
  });
};

export default uploadAssignmentToCloudinary;
