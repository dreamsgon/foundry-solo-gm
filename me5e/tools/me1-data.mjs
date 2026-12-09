/**
 * Mass Effect 1 item data (names, manufacturers and relative stats), as listed on the Mass Effect 1 wiki
 * (masseffect1.wiki.fextralife.com). Used only to derive ME5e-scale homebrew stats in build-items.mjs.
 * Weapons: [name, manufacturer, damage I, damage X, overheat shots I, overheat shots X, accuracy I, accuracy X]
 */
export const ME1_WEAPONS = {
  heavy_pistol: [
    ["Brawler", "Armax Arsenal", 208, 239, 24.6, 30.5, 77, 79],
    ["Cobra", "Hahne-Kedar Shadow Works", 134, 202, 15.3, 23.6, 57, 65],
    ["Edge", "Elkoss Combine", 112, 184, 13.4, 19.3, 38, 49],
    ["Harpy", "Cerberus Skunkworks", 157, 258, 14.4, 21.5, 86, 88],
    ["Judgement", "Batarian State Arms", 112, 184, 14.4, 21.5, 52, 61],
    ["Karpov", "Rosenkov Materials", 240, 276, 21.7, 26.2, 73, 75],
    ["Kessler", "Hahne-Kedar", 90, 147, 14.4, 21.5, 52, 61],
    ["Pinnacle", "Jormangund Technology", 134, 221, 17.9, 30.5, 76, 81],
    ["Raikou", "Ariake Technologies", 163, 221, 17.7, 24.4, 63, 68],
    ["Razer", "Kassa Fabrication", 224, 258, 23.1, 28.2, 75, 77],
    ["Stiletto", "Haliat Armory", 146, 239, 15, 22.9, 57, 65],
    ["Stinger", "Devlon Industries", 150, 202, 18.6, 26.2, 66, 71],
    ["Striker", "Elanus Risk Control", 101, 166, 13.9, 20.3, 47, 57],
    ["HMWP Basic", "Spectre Gear", 112, 152, 14.4, 17.6, 52, 57],
    ["HMWP Advanced", "Spectre Gear", 126, 176, 16.6, 22.3, 55, 61],
    ["HMWP Master", "Spectre Gear", 218, 294, 20.1, 29.3, 87, 88]
  ],
  shotgun: [
    ["Armageddon", "Kassa Fabrication", 280, 330, 5.5, 6.6, 80, 81],
    ["Avalanche", "Armax Arsenal", 260, 307, 6.1, 7.5, 81, 83],
    ["Executioner", "Batarian State Arms", 128, 236, 3.4, 4.4, 60, 69],
    ["Firestorm", "Devlon Industries", 180, 260, 4.5, 5.8, 72, 77],
    ["Geth Pulse Shotgun", "Geth Armory", 179, 330, 4.3, 12.3, 90, 93],
    ["Hurricane", "Elanus Risk Control", 115, 212, 3.3, 4.0, 56, 66],
    ["Hydra", "Cerberus Skunkworks", 179, 330, 3.4, 4.4, 88, 91],
    ["Katana", "Ariake Technologies", 197, 283, 4.2, 5.3, 70, 75],
    ["Savage", "Jormangund Technology", 154, 283, 4.6, 7.5, 80, 85],
    ["Scimitar", "Elkoss Combine", 128, 236, 3.1, 3.8, 48, 60],
    ["Sokolov", "Rosenkov Materials", 300, 354, 5, 5.8, 78, 80],
    ["Storm", "Hahne-Kedar", 102, 189, 3.4, 4.4, 60, 69],
    ["Tornado", "Haliat Armory", 166, 307, 3.6, 4.8, 64, 72],
    ["Viper", "Hahne-Kedar Shadow Works", 141, 260, 3.7, 5, 64, 72],
    ["HMWSG Basic", "Spectre Gear", 128, 188, 3.4, 3.9, 60, 65],
    ["HMWSG Advanced", "Spectre Gear", 147, 223, 4.1, 5, 63, 69],
    ["HMWSG Master", "Spectre Gear", 262, 378, 5, 7, 89, 91]
  ],
  assault_rifle: [
    ["Avenger", "Elkoss Combine", 150, 240, 34.8, 50.8, 1, 1],
    ["Banshee", "Elanus Risk Control", 135, 216, 36, 54, 1, 15],
    ["Breaker", "Kassa Fabrication", 294, 336, 60.6, 74.3, 49, 53],
    ["Crossfire", "Armax Arsenal", 273, 312, 64, 81, 52, 57],
    ["Diamond Back", "Hahne-Kedar Shadow Works", 165, 264, 39.8, 62.3, 10, 30],
    ["Geth Pulse Rifle", "Geth Armory", 280, 322, 29, 36, 80, 81],
    ["Gorgon", "Cerberus Skunkworks", 210, 336, 37.5, 56.8, 70, 77],
    ["Kovalyov", "Rosenkov Materials", 315, 360, 57, 69, 49, 53],
    ["Lancer", "Hahne-Kedar", 120, 192, 38, 57, 1, 23],
    ["Raptor", "Devlon Industries", 198, 264, 49, 69, 31, 42],
    ["Terminator", "Batarian State Arms", 150, 240, 37.5, 56.8, 1, 23],
    ["Thunder", "Haliat Armory", 195, 312, 39, 60.4, 10, 30],
    ["Torrent", "Jormangund Technology", 180, 288, 46.4, 80.5, 50, 61],
    ["Tsunami", "Ariake Technologies", 216, 288, 46.3, 64.4, 24, 36],
    ["HMWA Basic", "Spectre Gear", 150, 200, 37.5, 46.2, 1, 13],
    ["HMWA Advanced", "Spectre Gear", 168, 231, 43.3, 58.7, 7, 22],
    ["HMWA Master", "Spectre Gear", 288, 384, 52.5, 77.3, 72, 77]
  ],
  sniper_rifle: [
    ["Avenger", "Hahne-Kedar", 81, 168, 1.3, 1.4, 41, 52],
    ["Equalizer", "Haliat Armory", 133, 273, 1.3, 1.5, 47, 57],
    ["Geth Pulse Sniper Rifle", "Geth Armory", 143, 294, 1.5, 1.9, 84, 87],
    ["Hammer", "Elanus Risk Control", 92, 189, 1.2, 1.4, 35, 47],
    ["Harpoon", "Kassa Fabrication", 244, 294, 1.7, 1.9, 69, 71],
    ["Helix", "Jormangund Technology", 122, 252, 1.6, 2, 71, 76],
    ["Lightning Strike", "Batarian State Arms", 102, 210, 1.3, 1.4, 41, 52],
    ["Naginata", "Ariake Technologies", 166, 252, 1.5, 1.6, 55, 61],
    ["Punisher", "Armax Arsenal", 226, 273, 1.8, 2.0, 72, 74],
    ["Python", "Hahne-Kedar Shadow Works", 112, 231, 1.4, 1.6, 47, 57],
    ["Reaper", "Elkoss Combine", 102, 210, 1.2, 1.3, 24, 38],
    ["Striker", "Devlon Industries", 152, 231, 1.5, 1.8, 59, 64],
    ["Titan", "Cerberus Skunkworks", 143, 294, 1.3, 1.4, 82, 86],
    ["Volkov", "Rosenkov Materials", 261, 315, 1.6, 1.8, 66, 69],
    ["HMWSR Basic", "Spectre Gear", 102, 162, 1.3, 1.4, 41, 47],
    ["HMWSR Advanced", "Spectre Gear", 120, 195, 1.4, 1.6, 45, 52],
    ["HMWSR Master", "Spectre Gear", 221, 336, 1.7, 2, 83, 86]
  ]
};

/** Armor at tier X: [name, damage protection, shields, tech/biotic protection] */
export const ME1_ARMOR = {
  light: [
    ["Agent", 23, 175, 32], ["Assassin", 30, 175, 19], ["Colossus", 65, 375, 38], ["Duelist", 20, 250, 19],
    ["Explorer", 23, 200, 26], ["Gladiator", 30, 175, 19], ["Guardian", 20, 250, 19], ["Hydra", 23, 175, 32],
    ["Liberator", 23, 200, 26], ["Mantis", 30, 300, 38], ["Mercenary", 30, 325, 32], ["Onyx", 23, 175, 32],
    ["Phantom", 44, 350, 63], ["Phoenix", 20, 175, 38], ["Predator", 30, 300, 38], ["Predator X", 30, 450, 50],
    ["Scorpion", 30, 300, 38], ["Silverback", 30, 300, 38], ["Survivor", 23, 200, 26], ["Thermal", 23, 200, 26],
    ["Titan", 44, 250, 38], ["Ursa", 30, 300, 38]
  ],
  medium: [
    ["Agent", 35, 189, 21], ["Assassin", 42, 189, 6], ["Colossus", 71, 405, 28], ["Duelist", 32, 270, 6],
    ["Explorer", 35, 216, 14], ["Gladiator", 42, 189, 6], ["Guardian", 32, 270, 6], ["Hydra", 35, 189, 21],
    ["Liberator", 35, 216, 14], ["Mantis", 42, 324, 28], ["Mercenary", 42, 351, 21], ["Onyx", 35, 189, 21],
    ["Phantom", 54, 378, 57], ["Phoenix", 32, 189, 28], ["Predator", 42, 324, 28], ["Predator X", 42, 486, 42],
    ["Scorpion", 42, 324, 28], ["Silverback", 42, 324, 28], ["Survivor", 35, 216, 14], ["Thermal", 36, 216, 14],
    ["Titan", 54, 270, 28], ["Ursa", 42, 324, 28]
  ],
  heavy: [
    ["Assassin", 58, 210, 0], ["Battlemaster", 75, 420, 51], ["Berserker", 75, 420, 51], ["Colossus", 79, 450, 18],
    ["Duelist", 46, 300, 0], ["Explorer", 51, 240, 2], ["Gladiator", 58, 210, 0], ["Guardian", 48, 300, 0],
    ["Hydra", 51, 210, 10], ["Liberator", 51, 240, 2], ["Mantis", 58, 360, 18], ["Mercenary", 58, 390, 10],
    ["Onyx", 51, 210, 10], ["Phantom", 54, 378, 57], ["Phoenix", 46, 210, 18], ["Predator", 56, 360, 18],
    ["Predator X", 58, 540, 34], ["Rage", 75, 420, 51], ["Scorpion", 58, 360, 18], ["Survivor", 51, 240, 2],
    ["Titan", 66, 300, 18], ["Ursa", 58, 360, 18], ["Warlord", 48, 300, 0]
  ]
};
