// ONE switch for the avatar model:
//   "procedural" -> built-in stylized character (Track B, works today)
//   "glb"        -> your rigged model at public/avatar/avatar.glb (Track A)
// If "glb" is chosen but the file is missing or invalid, the procedural
// avatar is used and the reason is logged once in the console.
export const AVATAR_SOURCE = "procedural";

export const AVATAR_GLB_URL = "/avatar/avatar.glb";
export const AVATAR_SEQUENCE_URL = "/avatar/greeting.sequence.json";
export const AVATAR_POSTER_URL = "/avatar/poster.webp";
export const DRACO_DECODER_PATH = "/avatar/draco/";
