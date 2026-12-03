const mongoose = require("mongoose");

// A small round picture of the student's avatar character (made by the app on the phone), used as the
// big picture in the notifications their friends get. One per student.
const avatarPicSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, unique: true },
    data: { type: Buffer, required: true },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.models.AvatarPic || mongoose.model("AvatarPic", avatarPicSchema);
