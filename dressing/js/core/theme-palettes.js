// Les 19 palettes de couleurs de l'app (générées : fond, cartes, textes et accent, en clair et en sombre).
// Les textes gardent au moins 7:1 sur les cartes, l'accent au moins 4,5:1.
export const PALETTES = [
  {
    id: 'minuit', name: 'Minuit', line: 'Bleu nuit profond, accent bleu vif',
    light: { bg: '#e7f0fe', card: '#fafdff', card2: '#f0f6ff', tile: '#edf4ff', tile2: '#e2eaf9', ink: '#182233', ink2: '#414b5d', ink3: '#5a6475', accent: '#3a62e3', accentInk: '#ffffff' },
    dark: { bg: '#0b101b', card: '#181d28', card2: '#1d232e', tile: '#1f252f', tile2: '#272d38', ink: '#edf0f5', ink2: '#c3c7cf', ink3: '#9ea3ad', accent: '#527fff', accentInk: '#ffffff' },
  },
  {
    id: 'graphite', name: 'Graphite', line: 'Gris neutres, sobre et net',
    light: { bg: '#edeff2', card: '#fcfcfd', card2: '#f4f6f8', tile: '#f2f4f6', tile2: '#e7eaec', ink: '#1f2225', ink2: '#484b4e', ink3: '#616366', accent: '#5c6c83', accentInk: '#ffffff' },
    dark: { bg: '#0f1112', card: '#1c1e1f', card2: '#212325', tile: '#232526', tile2: '#2b2d2e', ink: '#eff0f1', ink2: '#c6c7c9', ink3: '#a2a3a5', accent: '#7a8aa0', accentInk: '#ffffff' },
  },
  {
    id: 'encre', name: 'Encre', line: 'Noir et blanc à fort contraste',
    light: { bg: '#f2f2f3', card: '#ffffff', card2: '#f8f8f9', tile: '#f4f4f5', tile2: '#e9e9eb', ink: '#0a0a0b', ink2: '#2b2b2e', ink3: '#4a4a4f', accent: '#2563eb', accentInk: '#ffffff' },
    dark: { bg: '#08080a', card: '#18181b', card2: '#1e1e22', tile: '#202024', tile2: '#2a2a2f', ink: '#fafafa', ink2: '#d4d4d8', ink3: '#a8a8b0', accent: '#3d7bff', accentInk: '#ffffff' },
  },
  {
    id: 'ocean', name: 'Océan', line: 'Bleus marins et reflets d’eau',
    light: { bg: '#dff3fe', card: '#f8feff', card2: '#eaf8ff', tile: '#e7f7ff', tile2: '#d9edf8', ink: '#0e2530', ink2: '#374e5a', ink3: '#4f6774', accent: '#0070b5', accentInk: '#ffffff' },
    dark: { bg: '#03131b', card: '#102028', card2: '#16252d', tile: '#17272f', tile2: '#1f2f37', ink: '#eaf1f5', ink2: '#bfc9cf', ink3: '#98a5ad', accent: '#308fd4', accentInk: '#ffffff' },
  },
  {
    id: 'lagon', name: 'Lagon', line: 'Turquoise clair, eau peu profonde',
    light: { bg: '#dcf5f5', card: '#f7fefe', card2: '#e9fafa', tile: '#e5f8f9', tile2: '#d7eff0', ink: '#092728', ink2: '#335051', ink3: '#4c6a6a', accent: '#007881', accentInk: '#ffffff' },
    dark: { bg: '#011415', card: '#0d2122', card2: '#132727', tile: '#142829', tile2: '#1c3131', ink: '#eaf2f2', ink2: '#bdcacb', ink3: '#97a7a7', accent: '#0a9aa3', accentInk: '#ffffff' },
  },
  {
    id: 'menthe', name: 'Menthe', line: 'Vert menthe frais',
    light: { bg: '#e1f5ec', card: '#f8fefb', card2: '#ecfaf4', tile: '#e8f8f1', tile2: '#dbefe6', ink: '#0f271e', ink2: '#385147', ink3: '#516a60', accent: '#007b59', accentInk: '#ffffff' },
    dark: { bg: '#04140e', card: '#12211b', card2: '#172721', tile: '#192822', tile2: '#21312a', ink: '#ebf2ef', ink2: '#c0cac6', ink3: '#9aa7a1', accent: '#11a07c', accentInk: '#ffffff' },
  },
  {
    id: 'sauge', name: 'Sauge', line: 'Vert grisé, calme',
    light: { bg: '#e9f2e9', card: '#fafdfa', card2: '#f1f8f1', tile: '#eff6ef', tile2: '#e3ede3', ink: '#1a251a', ink2: '#434e42', ink3: '#5c675c', accent: '#467554', accentInk: '#ffffff' },
    dark: { bg: '#0c130c', card: '#191f19', card2: '#1e251e', tile: '#202720', tile2: '#282f28', ink: '#eef1ee', ink2: '#c4c9c4', ink3: '#9fa59f', accent: '#639371', accentInk: '#ffffff' },
  },
  {
    id: 'foret', name: 'Forêt', line: 'Verts profonds de sous-bois',
    light: { bg: '#e1f5e5', card: '#f8fef9', card2: '#ecfaef', tile: '#e9f9ec', tile2: '#dcf0e0', ink: '#142619', ink2: '#3c5041', ink3: '#55695a', accent: '#277a4a', accentInk: '#ffffff' },
    dark: { bg: '#051509', card: '#122116', card2: '#18271c', tile: '#19291d', tile2: '#213125', ink: '#ebf2ed', ink2: '#c0cbc2', ink3: '#9aa79d', accent: '#4c9868', accentInk: '#ffffff' },
  },
  {
    id: 'matcha', name: 'Matcha', line: 'Vert thé, doux et lumineux',
    light: { bg: '#ecf2df', card: '#fbfdf8', card2: '#f3f8eb', tile: '#f1f6e7', tile2: '#e6edda', ink: '#1f2411', ink2: '#474e38', ink3: '#606751', accent: '#4e7900', accentInk: '#ffffff' },
    dark: { bg: '#0e1205', card: '#1b1f11', card2: '#212517', tile: '#222718', tile2: '#2a2f20', ink: '#eff1eb', ink2: '#c5c9bf', ink3: '#a1a599', accent: '#6a982c', accentInk: '#ffffff' },
  },
  {
    id: 'soleil', name: 'Soleil', line: 'Jaune miel et lumière chaude',
    light: { bg: '#f5efdc', card: '#fefcf7', card2: '#faf6e8', tile: '#f9f4e4', tile2: '#f0e9d6', ink: '#28210d', ink2: '#514a34', ink3: '#6a634d', accent: '#946200', accentInk: '#ffffff' },
    dark: { bg: '#151003', card: '#221d0f', card2: '#272314', tile: '#292416', tile2: '#312c1e', ink: '#f2f0e9', ink2: '#cac7bd', ink3: '#a7a397', accent: '#c48f00', accentInk: '#1a1608' },
  },
  {
    id: 'sable', name: 'Sable', line: 'Beige chaud, papier ensoleillé',
    light: { bg: '#f7eee1', card: '#fffcf8', card2: '#fbf5ec', tile: '#faf3e8', tile2: '#f1e8db', ink: '#2a200f', ink2: '#534938', ink3: '#6c6252', accent: '#95611a', accentInk: '#ffffff' },
    dark: { bg: '#160f06', card: '#231c13', card2: '#282218', tile: '#2a231a', tile2: '#322b21', ink: '#f3f0eb', ink2: '#cbc7c0', ink3: '#a8a29a', accent: '#b17c3b', accentInk: '#ffffff' },
  },
  {
    id: 'cuivre', name: 'Cuivre', line: 'Orange cuivré et terre cuite',
    light: { bg: '#feebe0', card: '#fffbf8', card2: '#fff3eb', tile: '#fff0e7', tile2: '#f9e5da', ink: '#2f1d12', ink2: '#5a4539', ink3: '#745e51', accent: '#ae4f1a', accentInk: '#ffffff' },
    dark: { bg: '#1a0d05', card: '#271a12', card2: '#2d1f17', tile: '#2f2119', tile2: '#372921', ink: '#f5efeb', ink2: '#cfc5bf', ink3: '#ada099', accent: '#ce6e3f', accentInk: '#ffffff' },
  },
  {
    id: 'corail', name: 'Corail', line: 'Corail vif et pêche',
    light: { bg: '#ffeae5', card: '#fffbf9', card2: '#fff2ee', tile: '#fff0eb', tile2: '#f9e4df', ink: '#301b16', ink2: '#5c443e', ink3: '#755d57', accent: '#c03c29', accentInk: '#ffffff' },
    dark: { bg: '#1b0c09', card: '#281916', card2: '#2d1f1b', tile: '#2f201d', tile2: '#382825', ink: '#f6eeec', ink2: '#d0c4c2', ink3: '#ada09c', accent: '#e05a45', accentInk: '#ffffff' },
  },
  {
    id: 'bordeaux', name: 'Bordeaux', line: 'Rouge vin, élégant',
    light: { bg: '#ffe8e9', card: '#fffafb', card2: '#fff1f2', tile: '#ffeeef', tile2: '#fce2e4', ink: '#301a1c', ink2: '#5c4345', ink3: '#765b5d', accent: '#a3294d', accentInk: '#ffffff' },
    dark: { bg: '#1c0a0c', card: '#291819', card2: '#2f1d1f', tile: '#311f20', tile2: '#392728', ink: '#f7eeee', ink2: '#d1c3c4', ink3: '#af9e9f', accent: '#d5627c', accentInk: '#ffffff' },
  },
  {
    id: 'rose', name: 'Rose poudré', line: 'Rose doux et tendre',
    light: { bg: '#fceaee', card: '#fffbfc', card2: '#fff2f5', tile: '#fef0f3', tile2: '#f6e4e8', ink: '#2f1b20', ink2: '#594449', ink3: '#725d62', accent: '#ae496f', accentInk: '#ffffff' },
    dark: { bg: '#190c10', card: '#26191d', card2: '#2b1f22', tile: '#2d2124', tile2: '#35292c', ink: '#f4eef0', ink2: '#cec4c7', ink3: '#aba0a2', accent: '#cc6489', accentInk: '#ffffff' },
  },
  {
    id: 'prune', name: 'Prune', line: 'Violet prune, chaleureux',
    light: { bg: '#fbe9f6', card: '#fffbff', card2: '#fef1fb', tile: '#fdeff9', tile2: '#f5e3f0', ink: '#2c1b28', ink2: '#574352', ink3: '#705c6b', accent: '#9a4583', accentInk: '#ffffff' },
    dark: { bg: '#180c15', card: '#251922', card2: '#2b1e28', tile: '#2d202a', tile2: '#352832', ink: '#f4eef2', ink2: '#cec4cb', ink3: '#ab9fa8', accent: '#bf6ba6', accentInk: '#ffffff' },
  },
  {
    id: 'lavande', name: 'Lavande', line: 'Mauve lavande, apaisant',
    light: { bg: '#f1ecfd', card: '#fdfbff', card2: '#f7f3ff', tile: '#f5f1ff', tile2: '#ece6f8', ink: '#241e30', ink2: '#4d465b', ink3: '#665f74', accent: '#7357c1', accentInk: '#ffffff' },
    dark: { bg: '#120e1a', card: '#1f1b27', card2: '#24202d', tile: '#26222f', tile2: '#2e2a37', ink: '#f1eff5', ink2: '#c8c5cf', ink3: '#a4a1ac', accent: '#8f76e1', accentInk: '#ffffff' },
  },
  {
    id: 'indigo', name: 'Indigo', line: 'Indigo électrique',
    light: { bg: '#eaeeff', card: '#fbfcff', card2: '#f2f5ff', tile: '#f0f3ff', tile2: '#e4e8fe', ink: '#1e2032', ink2: '#46495e', ink3: '#5e6277', accent: '#5a5ad8', accentInk: '#ffffff' },
    dark: { bg: '#0d0f1f', card: '#1a1c2b', card2: '#1f2131', tile: '#212333', tile2: '#292b3c', ink: '#eef0f7', ink2: '#c4c6d2', ink3: '#a0a2b0', accent: '#767bf5', accentInk: '#ffffff' },
  },
  {
    id: 'boreale', name: 'Boréale', line: 'Nuit polaire et lueurs vertes',
    light: { bg: '#d9f5f9', card: '#f6feff', card2: '#e6fafd', tile: '#e2f9fb', tile2: '#d3f0f3', ink: '#09262a', ink2: '#335053', ink3: '#4c696d', accent: '#007b52', accentInk: '#ffffff' },
    dark: { bg: '#001417', card: '#092124', card2: '#0f272a', tile: '#11292b', tile2: '#193134', ink: '#e9f2f3', ink2: '#bccbcc', ink3: '#95a7a9', accent: '#1fa67a', accentInk: '#ffffff' },
  },
];
