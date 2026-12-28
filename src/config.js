// Shared configuration for Baercelona vs Bavaria Munich.
// Scene coordinates are 1600 x 900 and get scaled to fit any viewport.

export const SCENE = { width: 1600, height: 900 };

// Game pace: scales the whole match simulation step (players, ball, timers,
// match clock). Slow is noticeably calmer to control; High is arcade-fast.
export const PACE_PRESETS = {
  slow: { label: 'Slow', multiplier: 0.7 },
  medium: { label: 'Medium', multiplier: 1 },
  high: { label: 'High', multiplier: 1.35 },
};
export const PACE_ORDER = ['slow', 'medium', 'high'];

export const STADIUM = {
  name: 'BÄREN ARENA',
  shortName: 'Bären Arena',
  capacity: 78420,
  matchday: 'MATCHDAY 01',
  kickoff: '20:45 CET',
  // Grass rectangle (includes the runoff strip).
  pitch: { x: 440, y: 254, w: 720, h: 468 },
  // White playing lines rectangle.
  play: { x: 452, y: 266, w: 696, h: 444 },
  // Track / apron between pitch and stands.
  apron: { x: 406, y: 220, w: 788, h: 536, r: 38 },
  // Inner edge of the seating bowl.
  bowl: { x: 110, y: 76, w: 1380, h: 768, r: 160 },
  // Outer roof ring.
  roof: { x: 86, y: 52, w: 1428, h: 808, r: 182 },
  // Point used for polar seating logic (sector angles, wave, aisles).
  center: { x: 800, y: 478 },
  // Pitch centre (slightly lower than the bowl centre by design).
  pitchCenter: { x: 800, y: 488 },
};

// Seating sectors: 16 clockwise wedges starting at the top of the bowl.
export const SECTOR_COUNT = 16;

// Radial stairways. Kept in config so the seat generator and the painter agree.
export const AISLE_US = [0.0625, 0.1875, 0.3125, 0.4375, 0.5625, 0.6875, 0.8125, 0.9375];
export const AISLE_HALF_ANGLE = 0.0085;

export const TEAMS = {
  baercelona: {
    id: 'baercelona',
    name: 'BAERCELONA',
    displayName: 'Baercelona',
    shortName: 'BAE',
    city: 'Barcelona',
    side: 'HOME',
    formation: '4-3-3',
    motto: 'Força Baercelona',
    colors: {
      primary: '#0b3f96',
      secondary: '#a30d47',
      accent: '#f5c84c',
      dark: '#061a3f',
      light: '#f4f7ff',
      navy: '#071c47',
    },
    // Positions follow the 4-3-3 slot grid in FORMATION_SLOTS.
    squad: [
      { number: 1, name: 'Lino Baerwart', position: 'GK' },
      { number: 2, name: 'Pau Pardo', position: 'RB' },
      { number: 3, name: 'Iker Solano', position: 'CB' },
      { number: 4, name: 'Mateu Grau', position: 'CB' },
      { number: 5, name: 'Nil Ferrán', position: 'LB' },
      { number: 6, name: 'Oriol Camps', position: 'CDM' },
      { number: 8, name: 'Thiago Marín', position: 'CM' },
      { number: 10, name: 'Luka Vidal', position: 'CM' },
      { number: 7, name: 'Biel Sastre', position: 'RW' },
      { number: 9, name: 'Dario Montes', position: 'ST' },
      { number: 11, name: 'Kenji Roig', position: 'LW' },
    ],
  },
  bavaria: {
    id: 'bavaria',
    name: 'BAVARIA MUNICH',
    displayName: 'Bavaria Munich',
    shortName: 'BAV',
    city: 'Munich',
    side: 'AWAY',
    formation: '4-2-3-1',
    motto: 'Mia San Mia',
    colors: {
      primary: '#d20a2e',
      secondary: '#f4f7fc',
      accent: '#0f7fc9',
      dark: '#5e0616',
      light: '#ffffff',
      navy: '#0c1f45',
    },
    // Positions follow the 4-2-3-1 slot grid in FORMATION_SLOTS.
    squad: [
      { number: 1, name: 'Luigi', position: 'GK' },
      { number: 2, name: 'Jonas Kessler', position: 'RB' },
      { number: 4, name: 'Lukas Brandt', position: 'CB' },
      { number: 5, name: 'Elias Hofer', position: 'CB' },
      { number: 3, name: 'Finn Albrecht', position: 'LB' },
      { number: 6, name: 'Leonhard Mayr', position: 'CDM' },
      { number: 8, name: 'Anton Seidel', position: 'CDM' },
      { number: 7, name: 'Moritz Falk', position: 'RM' },
      { number: 10, name: 'Tobias Kern', position: 'CAM' },
      { number: 11, name: 'Emil Wagner', position: 'LM' },
      { number: 9, name: 'Niklas Strom', position: 'ST' },
    ],
  },
};

export const TEAM_ORDER = ['baercelona', 'bavaria'];

// Normalised pitch slots for both formations: x/y run 0..1 from left to right
// and from own goal line to the opponent's goal line. Step 2 places the 22
// players on the pitch from these slots.
export const FORMATION_SLOTS = {
  '4-3-3': [
    { role: 'GK', x: 0.055, y: 0.5 },
    { role: 'RB', x: 0.24, y: 0.16 },
    { role: 'CB', x: 0.2, y: 0.38 },
    { role: 'CB', x: 0.2, y: 0.62 },
    { role: 'LB', x: 0.24, y: 0.84 },
    { role: 'CDM', x: 0.38, y: 0.5 },
    { role: 'CM', x: 0.5, y: 0.3 },
    { role: 'CM', x: 0.5, y: 0.7 },
    { role: 'RW', x: 0.68, y: 0.15 },
    { role: 'ST', x: 0.73, y: 0.5 },
    { role: 'LW', x: 0.68, y: 0.85 },
  ],
  '4-2-3-1': [
    { role: 'GK', x: 0.055, y: 0.5 },
    { role: 'RB', x: 0.24, y: 0.16 },
    { role: 'CB', x: 0.2, y: 0.38 },
    { role: 'CB', x: 0.2, y: 0.62 },
    { role: 'LB', x: 0.24, y: 0.84 },
    { role: 'CDM', x: 0.36, y: 0.38 },
    { role: 'CDM', x: 0.36, y: 0.62 },
    { role: 'RM', x: 0.56, y: 0.15 },
    { role: 'CAM', x: 0.55, y: 0.5 },
    { role: 'LM', x: 0.56, y: 0.85 },
    { role: 'ST', x: 0.74, y: 0.5 },
  ],
};

// LED board panel rotation (shared by top/bottom and side boards).
export const LED_PANELS = [
  { bg: '#0a2f6e', fg: '#ffd166', text: 'BÄREN ARENA' },
  { bg: '#8f0c3c', fg: '#ffffff', text: 'BAERCELONA' },
  { bg: '#c20a2c', fg: '#ffffff', text: 'BAVARIA MUNICH' },
  { bg: '#0d1628', fg: '#9cc4ff', text: 'MATCHDAY' },
  { bg: '#0a2f6e', fg: '#ffffff', text: 'FORÇA BAERCELONA' },
  { bg: '#eef2f8', fg: '#c20a2c', text: 'MIA SAN MIA' },
];
