#pragma once

// How the light responds to music. All of these can be changed while it plays.
struct MusicSettings {
  float bassLowHz = 30;
  float bassHighHz = 160;   // Kick drum and bass, but little of the voice or snare.
  float bassGate = 1;       // Ignore bass quieter than this, in millivolts.
  float trebleGate = 0;     // The same for treble.
  float smoothing = 0.4;    // 0 follows every wobble, 1 is very gentle.
  float fadeMs = 250;       // How long the light takes to die away.
  float glow = 0.1;         // Minimum light level while music is playing.
  float sensitivity = 0.6;  // How readily beats are shown when the pulse is unclear.
};
