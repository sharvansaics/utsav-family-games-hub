'use strict';

/**
 * Trivia Royale — Curated Family-Friendly Question Bank
 * 6 categories, 72 crisp, fun, accurate questions for ages 8 to 80.
 */

const TRIVIA_CATEGORIES = [
  { id: 'mixed', label: 'Mixed Family', icon: '🎲' },
  { id: 'general', label: 'General Knowledge', icon: '💡' },
  { id: 'movies', label: 'Movies & Pop', icon: '🎬' },
  { id: 'science', label: 'Science & Nature', icon: '🚀' },
  { id: 'world', label: 'World & Places', icon: '🌍' },
  { id: 'sports', label: 'Sports & Games', icon: '🏆' },
  { id: 'food', label: 'Food & Culture', icon: '🍕' },
];

const QUESTIONS = [
  // General Knowledge
  { id: 'g1', category: 'general', q: 'Which planet in our solar system is known as the Morning Star?', options: ['Mars', 'Venus', 'Mercury', 'Jupiter'], answer: 1 },
  { id: 'g2', category: 'general', q: 'How many colors are traditionally in a rainbow?', options: ['5', '6', '7', '8'], answer: 2 },
  { id: 'g3', category: 'general', q: 'Which instrument has 88 black and white keys?', options: ['Organ', 'Piano', 'Harpsichord', 'Accordion'], answer: 1 },
  { id: 'g4', category: 'general', q: 'What is the hardest naturally occurring substance on Earth?', options: ['Gold', 'Quartz', 'Diamond', 'Titanium'], answer: 2 },
  { id: 'g5', category: 'general', q: 'How many sides does a classic honeycomb cell have?', options: ['5', '6', '7', '8'], answer: 1 },
  { id: 'g6', category: 'general', q: 'Which language has the most native speakers in the world?', options: ['English', 'Spanish', 'Hindi', 'Mandarin Chinese'], answer: 3 },
  { id: 'g7', category: 'general', q: 'What do you call a group of lions?', options: ['Pack', 'Pride', 'Herd', 'Flock'], answer: 1 },
  { id: 'g8', category: 'general', q: 'Which month has an extra day during a leap year?', options: ['January', 'February', 'March', 'December'], answer: 1 },
  { id: 'g9', category: 'general', q: 'Which metal is liquid at standard room temperature?', options: ['Lead', 'Mercury', 'Silver', 'Aluminum'], answer: 1 },
  { id: 'g10', category: 'general', q: 'How many zeroes are in one billion?', options: ['6', '8', '9', '12'], answer: 2 },
  { id: 'g11', category: 'general', q: 'Which direction does the Sun rise from?', options: ['North', 'South', 'East', 'West'], answer: 2 },
  { id: 'g12', category: 'general', q: 'Who painted the famous Mona Lisa?', options: ['Vincent van Gogh', 'Pablo Picasso', 'Leonardo da Vinci', 'Michelangelo'], answer: 2 },

  // Movies & Pop
  { id: 'm1', category: 'movies', q: 'In "The Lion King", what is the name of Simba’s father?', options: ['Scar', 'Mufasa', 'Rafiki', 'Zazu'], answer: 1 },
  { id: 'm2', category: 'movies', q: 'Which animated movie features a talking snowman named Olaf?', options: ['Tangled', 'Brave', 'Frozen', 'Moana'], answer: 2 },
  { id: 'm3', category: 'movies', q: 'Who lives in a pineapple under the sea?', options: ['Patrick Star', 'SpongeBob SquarePants', 'Squidward', 'Mr. Krabs'], answer: 1 },
  { id: 'm4', category: 'movies', q: 'In "Harry Potter", which house does Harry belong to?', options: ['Slytherin', 'Ravenclaw', 'Hufflepuff', 'Gryffindor'], answer: 3 },
  { id: 'm5', category: 'movies', q: 'Which superhero is known as the Friendly Neighborhood Hero?', options: ['Batman', 'Iron Man', 'Spider-Man', 'Superman'], answer: 2 },
  { id: 'm6', category: 'movies', q: 'What is the name of the cowboy in "Toy Story"?', options: ['Buzz', 'Woody', 'Jesse', 'Rex'], answer: 1 },
  { id: 'm7', category: 'movies', q: 'Which Pixar movie is set inside the mind of a young girl named Riley?', options: ['Soul', 'Inside Out', 'Up', 'Coco'], answer: 1 },
  { id: 'm8', category: 'movies', q: 'In "Finding Nemo", what kind of fish is Nemo?', options: ['Goldfish', 'Angelfish', 'Clownfish', 'Pufferfish'], answer: 2 },
  { id: 'm9', category: 'movies', q: 'Which movie won Best Picture and tells the story of a royal family of musicians? Wait—actually, who directed "Jurassic Park"?', options: ['James Cameron', 'Steven Spielberg', 'Christopher Nolan', 'George Lucas'], answer: 1 },
  { id: 'm10', category: 'movies', q: 'What color is Pikachu in Pokémon?', options: ['Orange', 'Blue', 'Yellow', 'Green'], answer: 2 },
  { id: 'm11', category: 'movies', q: 'In "Despicable Me", what are the little yellow helpers called?', options: ['Goblins', 'Minions', 'Smurfs', 'Sprites'], answer: 1 },
  { id: 'm12', category: 'movies', q: 'Which magical school does Harry Potter attend?', options: ['Beauxbatons', 'Hogwarts', 'Durmstrang', 'Ilvermorny'], answer: 1 },

  // Science & Nature
  { id: 's1', category: 'science', q: 'What gas do plants absorb from the air to make food?', options: ['Oxygen', 'Nitrogen', 'Carbon Dioxide', 'Helium'], answer: 2 },
  { id: 's2', category: 'science', q: 'How many hearts does an octopus have?', options: ['1', '2', '3', '4'], answer: 2 },
  { id: 's3', category: 'science', q: 'Which organ pumps blood through the human body?', options: ['Lungs', 'Brain', 'Heart', 'Liver'], answer: 2 },
  { id: 's4', category: 'science', q: 'What is the fastest land animal on Earth?', options: ['Lion', 'Cheetah', 'Horse', 'Leopard'], answer: 1 },
  { id: 's5', category: 'science', q: 'What is H2O commonly known as?', options: ['Salt', 'Water', 'Sugar', 'Oxygen'], answer: 1 },
  { id: 's6', category: 'science', q: 'Which planet has the most prominent ring system?', options: ['Mars', 'Jupiter', 'Saturn', 'Neptune'], answer: 2 },
  { id: 's7', category: 'science', q: 'What is the largest mammal ever known to live on Earth?', options: ['African Elephant', 'Blue Whale', 'Giraffe', 'Polar Bear'], answer: 1 },
  { id: 's8', category: 'science', q: 'At what temperature does water boil at sea level (°C)?', options: ['50°C', '80°C', '100°C', '120°C'], answer: 2 },
  { id: 's9', category: 'science', q: 'Which part of the plant usually grows underground?', options: ['Leaves', 'Stem', 'Flower', 'Roots'], answer: 3 },
  { id: 's10', category: 'science', q: 'What kind of energy comes directly from the Sun?', options: ['Solar', 'Wind', 'Tidal', 'Geothermal'], answer: 0 },
  { id: 's11', category: 'science', q: 'Which bird is famous for being unable to fly and living in Antarctica?', options: ['Ostrich', 'Penguin', 'Kiwi', 'Flamingo'], answer: 1 },
  { id: 's12', category: 'science', q: 'How many bones are in an adult human body?', options: ['106', '206', '306', '406'], answer: 1 },

  // World & Places
  { id: 'w1', category: 'world', q: 'Which is the largest continent by land area?', options: ['Africa', 'Europe', 'Asia', 'North America'], answer: 2 },
  { id: 'w2', category: 'world', q: 'In which country is the Taj Mahal located?', options: ['Egypt', 'India', 'Turkey', 'Italy'], answer: 1 },
  { id: 'w3', category: 'world', q: 'What is the capital city of Japan?', options: ['Seoul', 'Kyoto', 'Tokyo', 'Osaka'], answer: 2 },
  { id: 'w4', category: 'world', q: 'Which ocean is the largest on Earth?', options: ['Atlantic', 'Indian', 'Arctic', 'Pacific'], answer: 3 },
  { id: 'w5', category: 'world', q: 'Where can you visit the Eiffel Tower?', options: ['Rome', 'Paris', 'London', 'Madrid'], answer: 1 },
  { id: 'w6', category: 'world', q: 'Which famous desert is the largest hot desert in the world?', options: ['Gobi', 'Kalahari', 'Sahara', 'Thar'], answer: 2 },
  { id: 'w7', category: 'world', q: 'Which country is famous for kangaroos and koalas?', options: ['New Zealand', 'Australia', 'South Africa', 'Canada'], answer: 1 },
  { id: 'w8', category: 'world', q: 'What is the tallest mountain peak above sea level?', options: ['K2', 'Mount Everest', 'Kangchenjunga', 'Kilimanjaro'], answer: 1 },
  { id: 'w9', category: 'world', q: 'Which city is famous for its canals and gondolas?', options: ['Venice', 'Vienna', 'Lisbon', 'Athens'], answer: 0 },
  { id: 'w10', category: 'world', q: 'In which country are the Great Pyramids of Giza?', options: ['Greece', 'Jordan', 'Egypt', 'Peru'], answer: 2 },
  { id: 'w11', category: 'world', q: 'What is the capital city of the United Kingdom?', options: ['Dublin', 'Edinburgh', 'London', 'Manchester'], answer: 2 },
  { id: 'w12', category: 'world', q: 'Which country has a maple leaf on its national flag?', options: ['Norway', 'Canada', 'Switzerland', 'Austria'], answer: 1 },

  // Sports & Games
  { id: 'sp1', category: 'sports', q: 'How many players are on a standard cricket team on the field?', options: ['9', '10', '11', '12'], answer: 2 },
  { id: 'sp2', category: 'sports', q: 'Which sport uses a shuttlecock?', options: ['Tennis', 'Badminton', 'Squash', 'Table Tennis'], answer: 1 },
  { id: 'sp3', category: 'sports', q: 'How many squares are on a standard chessboard?', options: ['48', '56', '64', '72'], answer: 2 },
  { id: 'sp4', category: 'sports', q: 'Which sport is known as "The Beautiful Game"?', options: ['Basketball', 'Football (Soccer)', 'Tennis', 'Baseball'], answer: 1 },
  { id: 'sp5', category: 'sports', q: 'In bowling, what do you call knocking down all 10 pins on the first roll?', options: ['Spare', 'Split', 'Strike', 'Turkey'], answer: 2 },
  { id: 'sp6', category: 'sports', q: 'How many rings are on the Olympic flag?', options: ['4', '5', '6', '7'], answer: 1 },
  { id: 'sp7', category: 'sports', q: 'In basketball, how many points is a shot made from beyond the arc?', options: ['1', '2', '3', '4'], answer: 2 },
  { id: 'sp8', category: 'sports', q: 'In Housie/Tambola, what is the highest possible number?', options: ['75', '80', '90', '99'], answer: 2 },
  { id: 'sp9', category: 'sports', q: 'Which chess piece can move in an L-shape?', options: ['Bishop', 'Rook', 'Knight', 'Queen'], answer: 2 },
  { id: 'sp10', category: 'sports', q: 'What color card means a player is sent off in football?', options: ['Yellow', 'Red', 'Green', 'Blue'], answer: 1 },
  { id: 'sp11', category: 'sports', q: 'In which game do you say "Checkmate"?', options: ['Checkers', 'Carrom', 'Chess', 'Ludo'], answer: 2 },
  { id: 'sp12', category: 'sports', q: 'How often are the Summer Olympic Games usually held?', options: ['Every 2 years', 'Every 3 years', 'Every 4 years', 'Every 5 years'], answer: 2 },

  // Food & Culture
  { id: 'f1', category: 'food', q: 'Which country is the birthplace of pizza?', options: ['France', 'Spain', 'Italy', 'Greece'], answer: 2 },
  { id: 'f2', category: 'food', q: 'What is the main ingredient in guacamole?', options: ['Cucumber', 'Avocado', 'Lime', 'Peas'], answer: 1 },
  { id: 'f3', category: 'food', q: 'Which sweet spice comes from the dried bark of a tree?', options: ['Vanilla', 'Cinnamon', 'Ginger', 'Saffron'], answer: 1 },
  { id: 'f4', category: 'food', q: 'Sushi originally comes from which country?', options: ['China', 'Thailand', 'Japan', 'Korea'], answer: 2 },
  { id: 'f5', category: 'food', q: 'Which fruit is famously associated with keeping the doctor away?', options: ['Banana', 'Orange', 'Apple', 'Mango'], answer: 2 },
  { id: 'f6', category: 'food', q: 'What color is the traditional spice saffron?', options: ['Green', 'Golden Red', 'Blue', 'Purple'], answer: 1 },
  { id: 'f7', category: 'food', q: 'Which popular breakfast food is made from batter cooked on a hot griddle?', options: ['Omelette', 'Pancake', 'Croissant', 'Bagel'], answer: 1 },
  { id: 'f8', category: 'food', q: 'Which nut is used to make traditional marzipan?', options: ['Peanut', 'Walnut', 'Almond', 'Cashew'], answer: 2 },
  { id: 'f9', category: 'food', q: 'Which country is known as the Land of Festivals like Diwali and Holi?', options: ['Brazil', 'India', 'Mexico', 'Japan'], answer: 1 },
  { id: 'f10', category: 'food', q: 'What is chocolate primarily made from?', options: ['Coffee beans', 'Cacao beans', 'Soybeans', 'Vanilla beans'], answer: 1 },
  { id: 'f11', category: 'food', q: 'Which curved yellow fruit is rich in potassium?', options: ['Pear', 'Banana', 'Lemon', 'Papaya'], answer: 1 },
  { id: 'f12', category: 'food', q: 'Which bread is traditionally shaped like a crescent?', options: ['Baguette', 'Croissant', 'Naan', 'Pita'], answer: 1 },

  // Bonus Family Pack — General
  { id: 'g13', category: 'general', q: 'Which geometric shape has 8 sides?', options: ['Hexagon', 'Heptagon', 'Octagon', 'Nonagon'], answer: 2 },
  { id: 'g14', category: 'general', q: 'What is the opposite of clockwise?', options: ['Downward', 'Counterclockwise', 'Reverse-north', 'Sideways'], answer: 1 },
  { id: 'g15', category: 'general', q: 'How many days are in a standard non-leap year?', options: ['364', '365', '366', '360'], answer: 1 },
  { id: 'g16', category: 'general', q: 'Which famous ship sank in 1912 on its maiden voyage?', options: ['Lusitania', 'Titanic', 'Britannic', 'Olympic'], answer: 1 },
  { id: 'g17', category: 'general', q: 'What color do you get when you mix blue and yellow?', options: ['Purple', 'Orange', 'Green', 'Brown'], answer: 2 },
  { id: 'g18', category: 'general', q: 'How many continents are there on Earth?', options: ['5', '6', '7', '8'], answer: 2 },

  // Bonus Family Pack — Movies & Pop
  { id: 'm13', category: 'movies', q: 'In "Aladdin", what is the name of the pet monkey?', options: ['Abu', 'Iago', 'Rajah', 'Genie'], answer: 0 },
  { id: 'm14', category: 'movies', q: 'Which Disney princess leaves a glass slipper behind?', options: ['Belle', 'Aurora', 'Cinderella', 'Ariel'], answer: 2 },
  { id: 'm15', category: 'movies', q: 'What is the name of Batman’s secret identity?', options: ['Clark Kent', 'Bruce Wayne', 'Tony Stark', 'Peter Parker'], answer: 1 },
  { id: 'm16', category: 'movies', q: 'In "Kung Fu Panda", what animal is Po?', options: ['Tiger', 'Monkey', 'Giant Panda', 'Crane'], answer: 2 },
  { id: 'm17', category: 'movies', q: 'Which movie features a house lifted into the sky by thousands of balloons?', options: ['Up', 'Brave', 'Luca', 'Bolt'], answer: 0 },
  { id: 'm18', category: 'movies', q: 'What is the name of the red race car in Disney’s "Cars"?', options: ['Mater', 'Lightning McQueen', 'Doc Hudson', 'Sally'], answer: 1 },

  // Bonus Family Pack — Science & Nature
  { id: 's13', category: 'science', q: 'Which planet is known as the Red Planet?', options: ['Venus', 'Mars', 'Jupiter', 'Mercury'], answer: 1 },
  { id: 's14', category: 'science', q: 'What do bees collect from flowers to make honey?', options: ['Dew', 'Nectar', 'Sap', 'Rainwater'], answer: 1 },
  { id: 's15', category: 'science', q: 'Which sense organ is used to smell?', options: ['Ears', 'Eyes', 'Nose', 'Tongue'], answer: 2 },
  { id: 's16', category: 'science', q: 'What is the center of an atom called?', options: ['Shell', 'Nucleus', 'Orbit', 'Core'], answer: 1 },
  { id: 's17', category: 'science', q: 'Which tree produces acorns?', options: ['Pine', 'Maple', 'Oak', 'Birch'], answer: 2 },
  { id: 's18', category: 'science', q: 'What is frozen water called?', options: ['Steam', 'Ice', 'Mist', 'Dew'], answer: 1 },

  // Bonus Family Pack — World & Places
  { id: 'w13', category: 'world', q: 'Which river is famously known as the longest in Egypt?', options: ['Amazon', 'Nile', 'Thames', 'Danube'], answer: 1 },
  { id: 'w14', category: 'world', q: 'Which country is shaped roughly like a boot?', options: ['Spain', 'Greece', 'Italy', 'Portugal'], answer: 2 },
  { id: 'w15', category: 'world', q: 'What is the capital city of India?', options: ['Mumbai', 'Kolkata', 'New Delhi', 'Bengaluru'], answer: 2 },
  { id: 'w16', category: 'world', q: 'Which landmark is a giant ancient stone amphitheater in Rome?', options: ['Acropolis', 'Colosseum', 'Stonehenge', 'Petra'], answer: 1 },
  { id: 'w17', category: 'world', q: 'Which country is home to the Statue of Liberty?', options: ['Canada', 'United States', 'United Kingdom', 'Australia'], answer: 1 },
  { id: 'w18', category: 'world', q: 'What is the capital city of France?', options: ['Lyon', 'Nice', 'Paris', 'Marseille'], answer: 2 },

  // Bonus Family Pack — Sports & Games
  { id: 'sp13', category: 'sports', q: 'In which board game do you collect rent and pass "GO"?', options: ['Scrabble', 'Monopoly', 'Clue', 'Risk'], answer: 1 },
  { id: 'sp14', category: 'sports', q: 'How many players are on a standard basketball team on the court?', options: ['4', '5', '6', '7'], answer: 1 },
  { id: 'sp15', category: 'sports', q: 'Which board game uses letter tiles to form words?', options: ['Chess', 'Scrabble', 'Ludo', 'Checkers'], answer: 1 },
  { id: 'sp16', category: 'sports', q: 'What do you call a score of zero in tennis?', options: ['Zero', 'Blank', 'Love', 'Miss'], answer: 2 },
  { id: 'sp17', category: 'sports', q: 'Which tabletop game involves pocketing wooden coins with a striker?', options: ['Carrom', 'Billiards', 'Uno', 'Dominoes'], answer: 0 },
  { id: 'sp18', category: 'sports', q: 'How many dice are usually rolled together in Snakes & Ladders?', options: ['1', '2', '3', '4'], answer: 0 },

  // Bonus Family Pack — Food & Culture
  { id: 'f13', category: 'food', q: 'Which popular Indian flatbread is baked in a clay tandoor oven?', options: ['Puri', 'Naan', 'Dosa', 'Idli'], answer: 1 },
  { id: 'f14', category: 'food', q: 'Which grain is the main ingredient in traditional risotto?', options: ['Oats', 'Barley', 'Rice', 'Wheat'], answer: 2 },
  { id: 'f15', category: 'food', q: 'What sweet golden liquid is produced by honeybees?', options: ['Maple syrup', 'Honey', 'Molasses', 'Caramel'], answer: 1 },
  { id: 'f16', category: 'food', q: 'Which citrus fruit is sour and commonly used to make lemonade?', options: ['Lemon', 'Mango', 'Peach', 'Pear'], answer: 0 },
  { id: 'f17', category: 'food', q: 'What is the main ingredient in traditional hummus?', options: ['Lentils', 'Chickpeas', 'Peanuts', 'Corn'], answer: 1 },
  { id: 'f18', category: 'food', q: 'Which festival is famously known as the Festival of Lights?', options: ['Holi', 'Diwali', 'Onam', 'Pongal'], answer: 1 },
];

// Clean up question m9 text
QUESTIONS.find((item) => item.id === 'm9').q = 'Who directed the classic dinosaur movie "Jurassic Park"?';

function getQuestionsForGame(category = 'mixed', count = 10) {
  const pool =
    category === 'mixed'
      ? QUESTIONS.slice()
      : QUESTIONS.filter((q) => q.category === category);

  // Shuffle Fisher-Yates
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const safeCount = Math.min(Math.max(5, Number(count) || 10), pool.length);
  return pool.slice(0, safeCount);
}

function sanitizeTriviaRules(input = {}) {
  const validCategories = TRIVIA_CATEGORIES.map((c) => c.id);
  const category = validCategories.includes(input.category) ? input.category : 'mixed';
  const maxAvailable = category === 'mixed' ? 25 : 18;
  const questionCount = Math.min(maxAvailable, Math.max(5, Number(input.questionCount) || 10));
  const timerSeconds = [10, 15, 20, 30].includes(Number(input.timerSeconds))
    ? Number(input.timerSeconds)
    : 15;
  const streakBonus = input.streakBonus !== false;

  return {
    category,
    questionCount,
    timerSeconds,
    streakBonus,
  };
}

module.exports = {
  TRIVIA_CATEGORIES,
  QUESTIONS,
  getQuestionsForGame,
  sanitizeTriviaRules,
};
