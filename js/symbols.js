// Symbol picker catalogue: [character, search keywords]. Everything here is
// covered by the bundled Noto Sans Symbols / Noto Emoji fonts.
export const SYMBOLS = {
  'Arrows': [
    ['←', 'left arrow'], ['→', 'right arrow'], ['↑', 'up arrow'], ['↓', 'down arrow'], ['↔', 'left right arrow'],
    ['↕', 'up down arrow'], ['↖', 'up left arrow'], ['↗', 'up right arrow'], ['↘', 'down right arrow'], ['↙', 'down left arrow'],
    ['⭠', 'thin left arrow'], ['⭢', 'thin right arrow'], ['⭡', 'thin up arrow'], ['⭣', 'thin down arrow'], ['⭤', 'thin left right arrow'],
    ['➜', 'heavy right arrow'], ['➔', 'heavy wide right arrow'], ['⮕', 'bold right arrow'], ['⬅', 'bold left arrow'], ['⬆', 'bold up arrow'],
    ['⬇', 'bold down arrow'], ['🔃', 'clockwise refresh rotate'], ['🔄', 'anticlockwise undo refresh repeat'], ['⤴', 'curve up arrow'], ['⤵', 'curve down arrow'],
    ['▶', 'play right triangle'], ['◀', 'left triangle'], ['▲', 'up triangle'], ['▼', 'down triangle'], ['⏏', 'eject'],
  ],
  'Marks': [
    ['✓', 'check tick yes'], ['✔', 'heavy check tick'], ['✗', 'cross no x'], ['✘', 'heavy cross x'], ['☐', 'empty checkbox'],
    ['☑', 'checked checkbox'], ['☒', 'crossed checkbox'], ['★', 'star filled'], ['☆', 'star outline'], ['✱', 'asterisk'],
    ['●', 'circle filled dot'], ['○', 'circle outline'], ['◉', 'fisheye target'], ['■', 'square filled'], ['□', 'square outline'],
    ['◆', 'diamond filled'], ['◇', 'diamond outline'], ['▪', 'small square'], ['•', 'bullet'],
    ['†', 'dagger'], ['‡', 'double dagger'], ['§', 'section'], ['¶', 'pilcrow paragraph'], ['❶', 'number one circled'],
    ['❷', 'number two circled'], ['❸', 'number three circled'], ['❹', 'number four circled'], ['❺', 'number five circled'], ['⓪', 'zero circled'],
  ],
  'Math & units': [
    ['°', 'degree temperature'], ['🌡', 'thermometer temperature celsius fahrenheit'], ['±', 'plus minus'], ['×', 'times multiply'],
    ['÷', 'divide'], ['≈', 'approximately'], ['≠', 'not equal'], ['≤', 'less or equal'], ['≥', 'greater or equal'],
    ['∞', 'infinity'], ['√', 'square root'], ['∑', 'sum sigma'], ['Δ', 'delta change'], ['π', 'pi'],
    ['µ', 'micro'], ['Ω', 'ohm omega resistance'], ['‰', 'per mille'], ['½', 'half'], ['¼', 'quarter'],
    ['¾', 'three quarters'], ['²', 'squared'], ['³', 'cubed'], ['Ø', 'diameter'],
    ['€', 'euro'], ['£', 'pound'], ['¥', 'yen'], ['©', 'copyright'], ['®', 'registered'], ['™', 'trademark'],
  ],
  'Warning & safety': [
    ['⚠', 'warning caution'], ['⚡', 'high voltage electricity lightning'], ['☢', 'radioactive'], ['☣', 'biohazard'], ['⛔', 'no entry'],
    ['🚫', 'prohibited forbidden'], ['☠', 'poison skull'], ['🔥', 'fire hot flammable'], ['❗', 'exclamation important'], ['❓', 'question'],
    ['⚕', 'medical'], ['✚', 'first aid cross'], ['♿', 'wheelchair accessible'], ['🚭', 'no smoking'], ['🧯', 'fire extinguisher'],
    ['🔒', 'locked'], ['🔓', 'unlocked'], ['🔑', 'key'], ['🚪', 'door exit'], ['⛽', 'fuel'],
  ],
  'Electrical & tech': [
    ['⏻', 'power on off'], ['⏼', 'power toggle'], ['⭘', 'power off'], ['⏚', 'ground earth'], ['⎓', 'dc direct current'],
    ['⌁', 'electric arrow'], ['🔌', 'plug'], ['🔋', 'battery'], ['💡', 'light bulb'],
    ['📶', 'signal wifi'], ['⌨', 'keyboard'], ['🖥', 'computer monitor'], ['🖨', 'printer'], ['💾', 'disk save'],
    ['🖱', 'mouse'], ['📱', 'phone mobile'], ['☎', 'telephone'], ['⚙', 'gear settings'], ['🔧', 'wrench tool'],
    ['🔨', 'hammer tool'], ['🔩', 'nut bolt'], ['📡', 'antenna satellite'], ['🔊', 'speaker volume'], ['🎧', 'headphones'],
  ],
  'Home & office': [
    ['⌂', 'house home'], ['🏠', 'house home'], ['✉', 'envelope mail'], ['✂', 'scissors cut'], ['✎', 'pencil'],
    ['✏', 'pencil write'], ['📁', 'folder'], ['📦', 'box package'], ['📅', 'calendar date'], ['⌚', 'watch'],
    ['⏰', 'alarm clock'], ['⌛', 'hourglass time'], ['🗑', 'trash bin'], ['♻', 'recycle'], ['🧺', 'basket laundry'],
    ['👕', 'shirt clothes'], ['🧦', 'socks'], ['🛏', 'bed'], ['🛁', 'bath'], ['🚿', 'shower'],
    ['🧸', 'toy teddy'], ['📚', 'books'], ['🎁', 'gift present'], ['🎄', 'christmas tree'], ['🪴', 'potted plant'],
    ['🧵', 'thread sewing'], ['🧶', 'yarn'], ['🪛', 'screwdriver'], ['🧰', 'toolbox'], ['🚗', 'car'],
  ],
  'Kitchen': [
    ['☕', 'coffee hot drink'], ['🍵', 'tea'], ['🥛', 'milk'], ['🍞', 'bread'], ['🧀', 'cheese'],
    ['🥚', 'egg'], ['🍎', 'apple fruit'], ['🍋', 'lemon'], ['🥕', 'carrot vegetable'], ['🌶', 'chili pepper spicy'],
    ['🧄', 'garlic'], ['🧅', 'onion'], ['🍚', 'rice'], ['🍝', 'pasta'], ['🥫', 'can tin'],
    ['🍯', 'honey'], ['🧂', 'salt'], ['🍪', 'cookie'], ['🍫', 'chocolate'], ['🫘', 'beans'],
    ['🌾', 'grain wheat flour'], ['🥜', 'peanut nut'], ['🍷', 'wine'], ['🍺', 'beer'], ['❄', 'frozen freezer snow'],
  ],
  'Nature & weather': [
    ['☀', 'sun'], ['☁', 'cloud'], ['☂', 'umbrella rain'], ['⛄', 'snowman'], ['❄', 'snowflake'],
    ['☘', 'shamrock'], ['✿', 'flower'], ['❀', 'flower outline'], ['⚘', 'flower stem'], ['🌱', 'seedling'],
    ['🌳', 'tree'], ['🌻', 'sunflower'], ['🍄', 'mushroom'], ['🐶', 'dog'], ['🐱', 'cat'],
    ['🐟', 'fish'], ['🐦', 'bird'], ['🐝', 'bee'], ['🌙', 'moon night'], ['⭐', 'star'],
  ],
  'Fun': [
    ['♥', 'heart'], ['♡', 'heart outline'], ['❤', 'red heart love'], ['♠', 'spade'], ['♣', 'club'],
    ['♦', 'diamond suit'], ['♪', 'music note'], ['♫', 'music notes'], ['☺', 'smile'], ['😀', 'grin happy'],
    ['🙂', 'smile'], ['😎', 'cool sunglasses'], ['👍', 'thumbs up'], ['👋', 'wave hello'], ['🎉', 'party'],
    ['🎂', 'birthday cake'], ['👶', 'baby'], ['⚽', 'soccer football'], ['🎮', 'game controller'], ['⚀', 'die one'],
    ['⚁', 'die two'], ['⚂', 'die three'], ['⚃', 'die four'], ['⚄', 'die five'], ['⚅', 'die six'],
  ],
};
