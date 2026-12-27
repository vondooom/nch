import type { BoardItem, ConditionStat, Dog, GearItem, Issue, LocalListing, MarketListing, Recipe, Story } from "./types";

const now = "2026-09-11T12:00:00.000Z";

export const extraIssues: Omit<Issue, "state" | "region">[] = [
  {
    id: "issue-10",
    number: 10,
    slug: "issue-10-scout-the-water",
    title: "Scout the water: July glassing, a pig that spoiled, and the boots we kept",
    blurb: "Where blacktail are actually drinking, why a warm hindquarter is a wasted hunt, and the knee boots that survived a rice lease.",
    date: "Aug 9, 2026",
    read: "6 min read",
    image: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `July is not a season. It is the month you earn September. This issue is a scouting note: which seeps still hold, which clear-cuts are a waste of diesel, and the pig we should have left because the ice chest was a suggestion.

The boots in the gear check are the unfancy ones. They kept water out of a rice ditch and did not fall apart in the truck. That is the review.

Dove is three weeks out. If your vest is still in a bin that smells like last year's sunflower dust, wash it now.

The Local Hunts Team · #010`,
  },
  {
    id: "issue-9",
    number: 9,
    slug: "issue-9-zero-the-copper",
    title: "Zero the copper: non-lead is the law, and your old zero is a rumor",
    blurb: "A Saturday at the range, the value copper load that grouped, and a reminder that leftover tags are a deadline.",
    date: "Aug 2, 2026",
    read: "5 min read",
    image: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `California takes wildlife with non-lead. That sentence is the whole regulation and somehow people still arrive at the range the night before opener with a new box and a shrug.

We shot the value copper load from the gear check. It printed where we told it to after we did the work. Your rifle will tell you something else until you let it.

Leftover tags are on the Board this week. Pay the premium tag you already drew. Hope is not a payment.

The Local Hunts Team · #009`,
  },
  {
    id: "issue-8",
    number: 8,
    slug: "issue-8-truck-binoculars",
    title: "The binoculars that live in the truck",
    blurb: "A 10x42 that grades deer at 400 yards, a quail loop worth walking, and the map app we open when the service dies.",
    date: "Jul 26, 2026",
    read: "6 min read",
    image: "https://images.unsplash.com/photo-1516731415730-0c607149933a?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `If the optic stays on the shelf, it is jewelry. This week we wrote up the 10x42 that has ridden in the same truck since the lens caps got lost. Clear enough. Cheap enough. Always there.

Also in the issue: a short quail loop above the valley, and the offline map we download before we lose service on the ridge. Screenshot a pin. Then download the tile. Both.

License year is not a suggestion. If you are reading this in July with last year's card, stop and fix it.

The Local Hunts Team · #008`,
  },
];

export const extraStories: Omit<Story, "state" | "region">[] = [
  {
    id: "story-public-miss",
    slug: "the-buck-we-did-not-shoot",
    title: "The buck we did not shoot",
    author: "Reader submission · B zone",
    date: "Sep 6, 2026",
    species: "Blacktail",
    excerpt: "A legal fork at last light, a wind that switched, and the walk out with an empty strap that still felt like the right hunt.",
    image: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `He was legal. We could see that. He was also 280 yards across a wind that had just turned, with ten minutes of light and a rest that was a knee and a hope.

We did not shoot. The truck ride was quiet in the good way. My brother said we would remember the deer longer than a bad hit, and he was right.

Public land gives you that choice more often than the stories admit. Send us the ones where you held off. Those count.`,
  },
  {
    id: "story-foothill-pig",
    slug: "last-light-pig-in-the-foothills",
    title: "Last light on a foothill pig",
    author: "Reader submission · Yuba foothills",
    date: "Aug 28, 2026",
    species: "Wild pig",
    excerpt: "Acorns, a creek bottom, and a sow we passed so we could take the lone boar that showed after the light went flat.",
    image: "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `Permission was a text from the landowner that morning, and we kept it. The first pigs were a sow and three of the year. We let them work the acorns.

The boar came out alone, late, and close enough that the shot was a formality. The ice was already in the truck because August does not negotiate.

If you hunt pigs, hunt them like the meat matters. It does.`,
  },
  {
    id: "story-pheasant-saturday",
    slug: "one-rooster-worth-the-drive",
    title: "One rooster, worth the drive",
    author: "Local Hunts desk · Sacramento Valley",
    date: "Nov 18, 2025",
    species: "Pheasant",
    excerpt: "A public field, a dog that finally checked back, and a single rooster that made the Saturday.",
    image: "https://images.unsplash.com/photo-1500382017468-9049fed747ef?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `We walked two hours for nothing you could put in a vest. The dog started checking in. That was the turn.

The rooster got up on the third pass, canal side, and folded clean. One bird. We ate him that week in the wild rice pot and did not apologize for the drive.

Some hunts are a limit. This one was a reason to go back.`,
  },
  {
    id: "story-goose-finish",
    slug: "the-honker-that-would-not-finish",
    title: "The honker that would not finish",
    author: "Reader submission · Colusa",
    date: "Jan 12, 2026",
    species: "Waterfowl",
    excerpt: "A January wind, a spread that was almost right, and the one goose that looked at the decoys and kept going.",
    image: "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
    body: `Everything else worked. The wind was right, the hide was low, the dog was quiet. A pair finished and we shot them well.

The single came from the north, looked, and left at the exact height where hope turns into a salute. We laughed because the alternative was a story about a skybust.

Send the hunts that were almost. They read truer than the limits.`,
  },
];

export const extraDogs: Omit<Dog, "state" | "region">[] = [
  {
    id: "dog-rio",
    slug: "rio",
    name: "Rio",
    breed: "Labrador · 3 years",
    week: "Issue #10 · Aug 9",
    story: "A rice-country Lab who sits through a finish and still wants the third bird. His owner says the ditch is the only place he is patient.",
    image: "https://images.unsplash.com/photo-1552053831-71594a27632d?fm=jpg&q=60&w=1200&auto=format&fit=crop",
    credit: "Photo by Camylla Battani on Unsplash",
    status: "published",
    updatedAt: now,
  },
  {
    id: "dog-june",
    slug: "june",
    name: "June",
    breed: "Brittany · 4 years",
    week: "Issue #9 · Aug 2",
    story: "Quail in the morning, a nap in the truck, and a point she will hold until you trip over her. Small dog, serious job.",
    image: "https://images.unsplash.com/photo-1581562444313-98be7b621dc2?fm=jpg&q=60&w=1200&auto=format&fit=crop",
    credit: "Photo of a pointing dog, Unsplash",
    status: "published",
    updatedAt: now,
  },
  {
    id: "dog-hank",
    slug: "hank",
    name: "Hank",
    breed: "German Shorthair · 6 years",
    week: "Issue #8 · Jul 26",
    story: "Pheasant, the occasional dove, and a bad habit of finding the bird in the thickest cane. Six seasons and he still acts like the first.",
    image: "https://images.unsplash.com/photo-1514134952839-71312e5b823f?fm=jpg&q=60&w=1200&auto=format&fit=crop",
    credit: "Photo by Andrew Whitham on Unsplash",
    status: "published",
    updatedAt: now,
  },
];

export const extraGear: Omit<GearItem, "state" | "region">[] = [
  {
    id: "gear-boots",
    slug: "unlined-knee-boots",
    name: "Unlined knee boots",
    category: "Marsh",
    badge: "Buy the boring pair",
    why: "Rice ditches and refuge mud. Unlined so they dry, tall enough that a step-in does not end the morning.",
    body: `Lined boots feel good in the store and rot in the truck. We run an unlined knee boot for valley ducks and a separate insulated pair for the days the water skins over.

Look at the sole. If it is a fashion lug, keep walking. You want something that stays on a muddy berm.

Dry them open, not in a heap. That is the whole maintenance plan.`,
    price: "~$80",
    issue: "Issue #10",
    image: "https://images.unsplash.com/photo-1551632811-561732d1e306?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
  },
  {
    id: "gear-light",
    slug: "headlamp-with-a-red-mode",
    name: "Headlamp with a red mode",
    category: "Camp",
    badge: "In every kit",
    why: "Walk in without lighting the whole marsh. Red for the pit, white for the blood trail, and a battery you replaced this year.",
    body: `The lamp that fails is the one with the battery from last January. We keep a simple headlamp with a red mode in the dove vest and another in the duck bag.

Red keeps your eyes and keeps you from spotlighting the spread while you fix a tangle. White is for after the shot, on the ground, close.

Put the spare battery in the same pocket every time. Mystery pockets are how mornings start late.`,
    price: "~$35",
    issue: "Issue #11",
    image: "https://images.unsplash.com/photo-1506905925346-21bda4d32df4?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
  },
  {
    id: "gear-shears",
    slug: "game-shears",
    name: "Game shears",
    category: "Camp & Kitchen",
    badge: "One pair, sharp",
    why: "Birds in the field and the garage. A dedicated pair that never sees cardboard.",
    body: `Kitchen scissors and game shears are different tools that people pretend are the same. Ours live in a pouch with a small sharpener and they do not open Amazon boxes.

Breast a dove, open a bird, trim a roast. Wipe them before the blood sets. Oil the pivot when the season starts, not when they squeak in December.

Buy one good pair. The three-pack that goes dull in a weekend is not a bargain.`,
    price: "~$25",
    issue: "Issue #7",
    image: "https://images.unsplash.com/photo-1556910103-1c027450aa1d?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
  },
  {
    id: "gear-map",
    slug: "offline-hunt-map",
    name: "Offline hunt map",
    category: "Camp",
    badge: "Download the tiles",
    why: "The ridge does not have service. A map you saved at home is the one that still works at the saddle.",
    body: `We are not loyal to a brand. We are loyal to the map that is on the phone when the bars are gone. Download the area the night before. Drop a pin on the truck. Tell someone the plan.

A screenshot is a backup, not the map. You cannot scroll a screenshot to the next drainage.

Public land, private land, and the fence between them should be obvious before you are standing on the fence.`,
    price: "Free–$30/yr",
    issue: "Issue #8",
    image: "https://images.unsplash.com/photo-1524661135-423995f22d0b?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    status: "published",
    updatedAt: now,
  },
];

export const extraRecipes: Omit<Recipe, "state" | "region">[] = [
  {
    id: "recipe-duck-pan",
    slug: "pan-duck-breast",
    title: "Pan duck breast",
    lede: "Score the skin, render it, and cook the breast to 165°F (74°C), checked with a food thermometer. This is the weeknight duck when you only brought two home.",
    need: ["Duck breasts, skin on", "Salt", "Black pepper", "A heavy pan", "An instant-read food thermometer", "Optional: a spoon of fig jam or a splash of stock"],
    method: [
      { h: "Score.", t: "Crosshatch the skin. Salt both sides. Leave them on a rack if you have twenty minutes." },
      { h: "Cold pan.", t: "Skin side down in a cold pan, then medium heat. Let the fat render. Do not rush it." },
      { h: "Flip and check.", t: "Turn onto the meat side and continue cooking until a food thermometer reads 165°F (74°C) in the thickest part of each breast, avoiding bone. For thin breasts, insert the probe from the side into the center. Reduce the heat if the outside browns too quickly; color and texture are not safety checks." },
      { h: "Rest.", t: "Five minutes. Slice. Spoon the jam or the pan juices, not both if you like it simple." },
    ],
    note: "If the birds were warm in the vest, this recipe will not save them. Ice in the field still comes first.",
    image: "/photos/recipes/pan-duck-breast.webp",
    status: "published",
    updatedAt: now,
  },
  {
    id: "recipe-chili",
    slug: "venison-chili",
    title: "Venison chili",
    lede: "Stew meat, a long simmer, and no apology about beans. This is the pot for the trim that will not make a steak.",
    need: ["Venison stew meat, cubed", "Onion and garlic", "Chili powder, cumin, oregano", "Crushed tomato", "Beans, if you are honest about wanting beans", "Stock"],
    method: [
      { h: "Brown.", t: "Salt the meat and brown it in batches. Gray meat makes gray chili." },
      { h: "Bloom.", t: "Onion, garlic, then the spices in the fat for a minute." },
      { h: "Simmer.", t: "Tomato, stock, meat. Low heat until a cube breaks with a spoon." },
      { h: "Beans last.", t: "Add them when the meat is close, so they do not turn to paste." },
    ],
    note: "A spoon of the rendered duck fat from the pan-breast recipe is a legal ingredient. We checked with ourselves.",
    image: "/photos/recipes/venison-chili.webp",
    status: "published",
    updatedAt: now,
  },
  {
    id: "recipe-quail",
    slug: "grilled-quail",
    title: "Grilled quail",
    lede: "Hot grill, a little salt, and lemon at the finish. Cook quail to 165°F (74°C), checked with a food thermometer; the clock alone cannot call it done.",
    need: ["Whole quail, spatchcocked", "Salt and pepper", "Olive oil or a smear of butter", "Lemon, if you have one", "An instant-read food thermometer"],
    method: [
      { h: "Flatten.", t: "Spatchcock so they cook even. Salt them." },
      { h: "Hot grate.", t: "Skin side down on a hot grill. Do not walk away." },
      { h: "Turn and check.", t: "Turn the birds and keep cooking until a food thermometer reads 165°F (74°C) in the thickest part of the breast and inner thigh of each bird, avoiding bone. Move to indirect heat if needed. Time, color, and texture are not safety checks." },
      { h: "Rest short.", t: "They are small. Two minutes is a rest. Lemon if you want it brighter." },
    ],
    image: "/photos/recipes/grilled-quail.webp",
    status: "published",
    updatedAt: now,
  },
  {
    id: "recipe-speck-fajitas",
    slug: "speck-fajitas",
    title: "Speck Fajitas",
    lede: "Plenty of you came home from the opener with geese, and a lot of goose meat ends up as freezer burn because folks don't know what to do with it. Here is the answer. A goose breast is dark, lean, and beefy, and when you slice it thin and sear it hot, it eats like skirt steak. Check the goose reaches 165°F (74°C) with a food thermometer. Specklebellies are the best on the table, but Canadas and snows work fine here too. If you need a refresher on getting the breasts off the bird, go back to Issue #16.",
    need: [
          "Two goose breasts (about a pound and a half)",
          "Two bell peppers and one onion sliced into strips",
          "Tortillas",
          "A cast-iron skillet",
          "An instant-read food thermometer with a thin probe",
          "For the marinade: the juice of two limes, three tablespoons of oil, two tablespoons of soy sauce, three minced garlic cloves, a teaspoon each of cumin and chili powder, half a teaspoon of smoked paprika, salt, and pepper.",
          "Optional: a minced jalape\u00f1o, cilantro, sour cream, salsa, and avocado to finish."
    ],
    method: [
      { h: "Clean them up.", t: "Trim any fat, silver skin, and bloodshot meat. Feel for shot and dig out every pellet you find." },
      { h: "Slice it.", t: "Put the breasts in the freezer for 20 to 30 minutes so they firm up, then slice about a quarter inch thick against the grain. Thin slices are the whole trick." },
      { h: "Marinate.", t: "Mix the marinade, add the meat, and refrigerate two to six hours. Don't go overnight, or the lime turns the meat mushy." },
      { h: "Cook the veggies first.", t: "Get the skillet hot with a little oil and cook the peppers and onion until they char at the edges but still have some bite. Pull them out." },
      { h: "Sear the goose.", t: "Shake off the extra marinade and pat the slices dry. Sear in small batches without crowding the skillet. Check the thickest slices with a thin-probe food thermometer inserted from the side into the center, avoiding bone. The goose must reach 165°F (74°C); a minute count, color, or texture cannot establish doneness." },
      { h: "Bring it together.", t: "Toss the meat and veggies back in the pan for 30 seconds, warm your tortillas, and serve right away." },
    ],
    note: "Doneness and safety note: cook all game-bird meat to 165°F (74°C), verified with a food thermometer, for everyone at the table. Color and texture are not reliable safety indicators. Wear nitrile gloves while you clean birds, and get your geese into the cooler from Issue #15 quickly, because 70 degree afternoons still sour birds left in a pile.",
    status: "published",
    updatedAt: "2026-10-25T14:00:00.000Z",
  },
  {
    id: "recipe-wild-duck-leg-confit",
    slug: "wild-duck-leg-confit",
    title: "Wild Duck Leg Confit",
    lede: "Plenty of hunters breast out their ducks and leave the legs behind. Don't. Wild duck legs are tough, sinewy, and full of flavor, which makes them perfect for a slow cook. Confit means cooking them low and slow while fully covered in fat, and it turns those little drumsticks into tender meat that pulls right off the bone. Save legs in the freezer through the season (vacuum sealed, like we covered in Issue #7) until you have a batch. Check the legs reach 165°F (74°C) with a food thermometer, then continue cooking for tenderness.",
    need: [
      "12 to 16 duck legs (thigh and drumstick, skin on if you plucked)",
      "Kosher salt",
      "Black pepper",
      "Four or five crushed garlic cloves",
      "Fresh thyme",
      "Two bay leaves",
      "Enough rendered duck fat, lard, or olive oil to cover the legs completely (a combination works fine)",
      "A small heavy baking dish or Dutch oven where the legs fit snugly",
      "An instant-read food thermometer",
    ],
    method: [
      { h: "Clean them up.", t: "Pull stray feathers, trim off any bloodshot meat, and feel for shot. Dig out every pellet you find." },
      { h: "Cure overnight.", t: "Season the legs heavily with salt and pepper (roughly a tablespoon of kosher salt per pound), toss with the garlic, thyme, and bay, then cover and refrigerate 12 to 24 hours." },
      { h: "Rinse and dry.", t: "Rinse off the cure and pat the legs bone-dry. This keeps the finished meat from turning out too salty." },
      { h: "Cover in fat.", t: "Pack the legs snugly into the dish, tuck the garlic and herbs in around them, and pour in warmed fat until every leg is fully submerged. Snug is the key, because a tight dish takes less fat." },
      { h: "Cook low and slow.", t: "Cover and set in a 225-degree oven for four to six hours. Use a food thermometer in the thickest part of each leg, avoiding bone, to verify at least 165°F (74°C). Continue cooking until the meat pulls easily from the bone; tenderness is the texture goal, not the safety check. Older, tougher birds take longer." },
      { h: "Crisp and serve.", t: "Lift the legs out, let the fat drip off, and crisp them skin-side down in a hot cast-iron skillet for a few minutes. Eat them whole, or shred the meat into tacos, fried rice, or a hash with eggs at camp." },
    ],
    note: "Doneness and safety note: all game-bird meat must reach 165°F (74°C), checked with a food thermometer in the thickest part, avoiding bone. For confit, keep cooking after that check until fork-tender; color and texture do not establish safety. Old-world confit was stored for months in its fat, but play it safe: refrigerate leftovers covered in fat and use them within about a week, or vacuum seal and freeze. Strain and save the fat for your next batch or for frying potatoes. Wear nitrile gloves when you clean birds, and get them into the cooler from Issue #15 quickly after the hunt.",
    status: "published",
    updatedAt: "2026-11-01T14:00:00.000Z",
  },
  {
    id: "recipe-how-to-pluck-and-wax-a-duck",
    slug: "how-to-pluck-and-wax-a-duck",
    title: "How to Pluck and Wax a Duck",
    lede: "Breasting out a duck is fast, but you leave the skin, the fat, and the legs behind. A plucked duck roasts whole, crisps up in a pan, and keeps better in the freezer. Dry plucking gets you most of the way, and a quick wax dip pulls the stubborn down and pin feathers that make plucking by hand a chore. Last week we turned the legs into confit (Issue #22). This week we keep the whole bird. When you cook it, verify 165°F (74°C) with a food thermometer.",
    need: [
      "Your ducks, kept cold",
      "A few pounds of paraffin wax (household canning paraffin or a commercial duck wax)",
      "A large pot you are done using for food",
      "A propane burner set up outdoors",
      "Water",
      "A big cooler or tub of ice water",
      "A sharp knife or game shears",
      "Nitrile gloves",
      "A fire extinguisher close by",
      "An instant-read food thermometer for cooking the bird",
    ],
    method: [
      { h: "Know the rule first.", t: "Federal law requires the head or one fully feathered wing to stay attached to each duck and goose while you transport it from the field to your home or a processor. Do your plucking at home, or leave one wing fully feathered until you get there." },
      { h: "Rough pluck dry.", t: "Work a cool bird with your thumb, pulling a few feathers at a time in the direction they grow. Start at the breast and work around. Go slow over the breast, since wild duck skin tears easily. Clip the wings off at the first or second joint and take the head and feet if you haven't." },
      { h: "Melt the wax on water.", t: "Fill the pot about two-thirds with water, bring it to a near boil, and add the wax. It melts and floats as a layer on top. The water keeps the wax from overheating, so never melt wax straight over a flame." },
      { h: "Dip, chill, repeat.", t: "Holding the bird by the neck or a leg, dip it slowly through the wax layer and pull it out. Plunge it into the ice water to harden the coat, then dip again. Two or three coats builds a shell thick enough to peel." },
      { h: "Peel it off.", t: "Once the wax is hard, crack it and peel it away. The down and pin feathers come with it. Strain the used wax through a screen or old cloth and save it for next time." },
      { h: "Clean and cool.", t: "Gut the bird, rinse the cavity, feel for shot, and get it back on ice. When you cook the bird, use a food thermometer to verify 165°F (74°C) in the thickest part of the breast and inner thigh, avoiding bone; check the inner wing on whole birds too. For separate breasts or legs, check the thickest part of each piece, avoiding bone. Color and texture are not safety checks. Or vacuum seal and keep cold for later (Issue #7)." },
    ],
    note: "Doneness and safety note: paraffin is flammable. Do this outdoors, keep the water under the wax at all times, never leave the pot unattended, and keep that extinguisher in reach. For everyone at the table, all game-bird meat must reach 165°F (74°C), verified with a food thermometer. A wax dip is preparation, not cooking; follow the temperature checks in the method before serving. Wear nitrile gloves while you work, and keep the birds cold from the field to the kitchen with the cooler from Issue #15.",
    status: "published",
    updatedAt: "2026-11-08T15:00:00.000Z",
  },
  {
    id: "recipe-keeping-ducks-cool-from-the-blind-to-the-truck",
    slug: "keeping-ducks-cool-from-the-blind-to-the-truck",
    title: "Keeping Ducks Cool from the Blind to the Truck",
    lede: "How your ducks taste gets decided long before they hit the pan. It happens in the hours between the shot and the cooler. Ducks Unlimited sums up game care in three words: cool, dry, and clean. Even on a cool November morning, a pile of ducks in the corner of the blind holds its own heat, and by the time you pull the decoys the birds at the bottom have started to turn. Here is how to bring them home in the shape they deserve.",
    need: [
      "A game strap or two",
      "The cooler from Issue #15, loaded with ice",
      "A few plastic bags",
      "A roll of paper towels",
      "Nitrile gloves",
      "A sharp knife",
    ],
    method: [
      { h: "Don't pile them.", t: "Warm birds stacked together trade heat and can't cool down. Every bird you add to the pile slows down the ones underneath it." },
      { h: "Strap them and hang them.", t: "Put each bird on a game strap as it comes in and hang the strap in the blind or boat, in the shade, where air can move around it. It keeps the birds off the mud and lets them cool from all sides." },
      { h: "Gut them on warm days.", t: "If the afternoon is mild or you still have a long day ahead, make a small cut between the bottom of the breastbone and the vent, pull the innards, and wipe the cavity out with paper towels. Gutting cools a bird much faster. Leave the head or a fully feathered wing on (more on that below)." },
      { h: "Keep them dry and out of the sun.", t: "Moisture and heat are what spoil birds. If you rinse a cavity, dry it right away, and don't leave a strap of ducks lying on a dark tailgate in the midday sun." },
      { h: "Give them air on the ride home.", t: "Lay the birds side by side, not in a heap, and never in a closed trunk where the heat can't escape. If the drive is long or the day is warm, bag them individually and set them on ice in the cooler." },
      { h: "Clean them the same day.", t: "Breast them out (Issue #16), pluck them (Issue #23), or save the legs for confit (Issue #22), then get the meat in the fridge or vacuum sealed (Issue #7)." },
    ],
    note: "Doneness and safety note: the goal is to get the meat down to 35 to 40 degrees as fast as you can, because anything above 40 is where bacteria grow. If a bird smells off when you clean it, toss it. It isn't worth anyone getting sick. On the legal side, California requires every game bird you possess or transport to keep a fully feathered wing or the head attached until it reaches your home or a processor, or is being prepared to eat. Doves need the wing. If a buddy hauls your birds home for you, tag them first with your name, address, hunting license number, species and number of birds, the date and place you took them, and your signature. Wear nitrile gloves when you gut and clean, and wash your hands and knife with hot soapy water when you're done.",
    status: "published",
    updatedAt: "2026-11-15T15:00:00.000Z",
  },
  {
    id: "recipe-braised-pheasant-with-mushrooms",
    slug: "braised-pheasant-with-mushrooms",
    title: "Braised Pheasant with Mushrooms",
    lede: "Pheasant is lean, and a roasted rooster can go dry fast. Braising fixes that. The bird cooks low and slow in a covered pot with mushrooms, wine, and stock, then finishes in a little cream. It's a cold, rainy week kind of dinner, and it holds its own next to a turkey on the holiday table. Last week we said a good pair of game shears (Issue #24) makes quick work of quartering a rooster. This is where you put them to work.",
    need: [
      "Two pheasants, cut into legs, thighs, and breast halves (skin on if you plucked them the way we did ducks in Issue #23)",
      "Half a cup of flour",
      "Salt and black pepper",
      "Two tablespoons each of butter and olive oil",
      "Three or four strips of bacon, chopped (optional, but worth it)",
      "One yellow onion, diced",
      "Eight ounces of mushrooms, sliced",
      "Three garlic cloves, minced",
      "A few sprigs of fresh thyme",
      "Half a cup of dry white wine",
      "One and a half cups of chicken stock",
      "Half a cup of heavy cream",
      "A Dutch oven with a lid",
      "An instant-read thermometer",
    ],
    method: [
      { h: "Clean and season.", t: "Pull stray feathers, trim off any bloodshot meat, and feel for shot. Dig out every pellet you find. Season the pieces with salt and pepper and dredge them lightly in flour." },
      { h: "Brown the bird.", t: "Heat the oven to 300 degrees. Render the bacon in the Dutch oven over medium heat and set it aside, then add the butter and oil. Brown the pheasant pieces in batches, skin-side down first, a few minutes per side. Don't crowd the pot. Set the pieces aside." },
      { h: "Build the sauce.", t: "Cook the onion and mushrooms in the same pot until the mushrooms brown and give up their liquid. Stir in the garlic for a minute, pour in the wine, and scrape up the browned bits. Add the stock and thyme and bring it to a simmer." },
      { h: "Legs go in first.", t: "Nestle the legs and thighs into the liquid, cover, and slide the pot into the oven for about an hour. The legs are the tough part of the bird and need the most time." },
      { h: "Breasts go in last.", t: "Add the breast pieces and the bacon, cover again, and braise another 20 to 30 minutes, until the breasts hit temperature (see below). Breasts that go in with the legs come out dry." },
      { h: "Finish with cream.", t: "Move the pot to the stove, pull the pheasant out, and stir in the cream. Simmer a few minutes until the sauce coats a spoon, then taste for salt. Return the pheasant and serve over mashed potatoes, wild rice, or egg noodles." },
    ],
    note: "Doneness and safety note: USDA guidance for poultry, game birds included, is 165 degrees, so check the thickest part of the breast and thigh with your thermometer. The legs should be tender enough to pull from the bone. Pheasant legs carry stiff tendons, so warn your guests or shred the leg meat off the tendons before serving. Wear nitrile gloves when you clean birds, keep them cold until they hit the pot (Issue #24), and remind the table there could be a stray pellet.",
    status: "published",
    updatedAt: "2026-11-22T15:00:00.000Z",
  },
  {
    id: "recipe-duck-and-goose-bone-broth",
    slug: "duck-and-goose-bone-broth",
    title: "Duck and Goose Bone Broth",
    lede: "You breast out a strap of ducks (Issue #16) and toss everything else. That pile of backs, necks, and wings is a pot of rich, dark broth waiting to happen. Roast the bones hard, simmer them low all day, and you've got the base for soup, gumbo, and gravy all winter. Or pour it into a thermos (see Gear Check) and sip it in the blind. It's one of the options in this week's poll for a reason.",
    need: [
      "The carcasses from six to ten ducks or three to four geese (backs, necks, wing bones, and leg bones)",
      "One yellow onion, halved",
      "Two carrots and two celery ribs, cut in chunks",
      "Four garlic cloves, smashed",
      "Two bay leaves",
      "A few sprigs of fresh thyme",
      "A teaspoon of whole black peppercorns",
      "One to two tablespoons of apple cider vinegar",
      "Cold water",
      "Salt",
      "A sheet pan",
      "A big stockpot or slow cooker",
      "A fine strainer and cheesecloth",
      "Shallow containers for cooling",
    ],
    method: [
      { h: "Clean the frames.", t: "Pull feathers, cut away bloodshot meat, and dig out every pellet and wad you can find. Scrape out the lungs along the backbone, since they turn broth bitter, and cut off the oil gland at the base of the tail." },
      { h: "Roast them hard.", t: "Spread the bones on a sheet pan and roast at 425 degrees for 30 to 45 minutes, until they're deep brown. Toss the onion and carrots on the pan for the last 15 minutes. Browning is where the color and flavor come from." },
      { h: "Start cold, go slow.", t: "Move everything to the pot, splash a little water on the hot pan to scrape up the browned bits, and pour that in too. Cover the bones with cold water by an inch or two, add the vinegar, and bring it up to a bare simmer. Never a hard boil, or the broth turns cloudy and greasy. Skim the foam that rises in the first half hour." },
      { h: "Give it all day.", t: "Keep it barely simmering for six to eight hours on the stove, or 10 to 12 hours on low in a slow cooker. Top it off with water so the bones stay covered. Add the celery, garlic, bay, thyme, and peppercorns for the last two hours." },
      { h: "Strain it twice.", t: "Pour it through a colander to catch the bones, then through a fine strainer lined with cheesecloth. The second pass catches bone shards and any stray shot you missed." },
      { h: "Cool it, then skim the fat.", t: "Chill it fast (see below). By morning the fat will set in a cap on top. Lift it off and save it for confit (Issue #22) or roasting potatoes. If the broth underneath has turned to jelly, you did it right. That's the collagen. Salt it when you use it, not before." },
    ],
    note: "Doneness and safety note: a big pot of hot broth takes a long time to cool, and that's where bacteria grow. USDA guidance is to get leftovers into the fridge within two hours, so split the broth into shallow containers or set the pot in an ice bath in the sink before it goes in. It keeps three to four days in the fridge, or freeze it in flat bags (Issue #7) for three to four months. Bring it to a rolling boil before you drink it or pour it into a thermos. Only use birds that were healthy when you shot them and kept cold after (Issue #24), wear gloves while you clean, and wash up afterward, the same bird flu precautions we covered in Issue #25.",
    status: "published",
    updatedAt: "2026-11-29T15:00:00.000Z",
  },
  {
    id: "recipe-upland-mixed-bag-pot-pie",
    slug: "upland-mixed-bag-pot-pie",
    title: "Upland Mixed-Bag Pot Pie",
    lede: "A rooster, a couple of quail, and a few doves don't add up to much on their own. Put them under one crust and they make dinner for the whole family. Pot pie is built for exactly that kind of mixed bag, like the one in this week's Showcase, and it uses the bone broth from Issue #26 the way it was meant to be used.",
    need: [
      "One pheasant, cut into pieces",
      "Two to four quail",
      "Six to eight dove breast halves (optional, use what's in the bag)",
      "About six cups of duck or goose broth (Issue #26) or chicken stock",
      "Four tablespoons of butter, plus one more for the doves",
      "One yellow onion, diced",
      "Two carrots and two celery ribs, diced",
      "Eight ounces of mushrooms, sliced (optional)",
      "Two garlic cloves, minced",
      "A third of a cup of flour",
      "Half a cup of heavy cream",
      "One cup of frozen peas",
      "A teaspoon of fresh thyme leaves",
      "Salt and black pepper",
      "One sheet of puff pastry or a single pie crust",
      "One egg, beaten",
      "A 10-inch cast-iron skillet or a deep baking dish",
      "An instant-read thermometer",
    ],
    method: [
      { h: "Clean the bag.", t: "Pull stray feathers, trim off any bloodshot meat, and feel for shot. Dig out every pellet you find." },
      { h: "Poach the pheasant and quail.", t: "Put them in a pot, cover with broth (top off with water if you need to), and keep it at a bare simmer for 30 to 45 minutes, until the meat is tender and hits temperature (see below). Pull the birds out to cool, then strain the broth and save about two and a half cups." },
      { h: "Pick the meat.", t: "Pull the meat off the bones in bite-size pieces. Pheasant legs carry stiff tendons (Issue #25), so pick around them. Toss the bones back in the freezer for your next batch of broth." },
      { h: "Sear the doves.", t: "Dice the dove breasts, season with salt and pepper, and sear them in a tablespoon of butter over medium-high heat for a minute or two, just until cooked through. Set them aside. Dove goes livery if it cooks too long, and it will see more heat in the oven." },
      { h: "Build the filling.", t: "Heat the oven to 400 degrees. Melt four tablespoons of butter in the skillet and cook the onion, carrots, celery, and mushrooms until soft, about eight minutes. Stir in the garlic for a minute, then the flour, and cook it for two minutes. Slowly whisk in the hot broth and simmer until it thickens. Stir in the cream and thyme, season with salt and pepper, then fold in all the meat and the peas." },
      { h: "Top it and bake.", t: "Lay the pastry over the skillet, trim it, crimp the edges, cut a few vents, and brush it with the beaten egg. Bake 25 to 35 minutes, until the crust is deep golden and the filling bubbles at the vents. Let it rest 10 minutes before you serve it." },
    ],
    note: "Doneness and safety note: USDA guidance for poultry, game birds included, is 165 degrees. Check the pheasant and quail before you pick them, and check the center of the filling before it comes out of the oven. Get leftovers into the fridge within two hours, eat them within three to four days, and reheat them to 165. Wear gloves when you clean birds, keep them cold until they hit the pot (Issue #24), and remind the table there could be a stray pellet.",
    status: "published",
    updatedAt: "2026-12-06T15:00:00.000Z",
  },
  {
    id: "recipe-ground-venison-chili",
    slug: "ground-venison-chili",
    title: "Venison Chili",
    lede: "Back in Issue #11, we promised the grind crowd a chili. With frosty mornings all week, it's time.",
    need: [
      "Two pounds of ground venison",
      "A quarter pound of chopped bacon or half a pound of ground pork",
      "One onion and one bell pepper, diced",
      "Four garlic cloves, minced",
      "Three tablespoons of chili powder",
      "One tablespoon of cumin",
      "A teaspoon each of smoked paprika and oregano",
      "Two tablespoons of tomato paste",
      "One 28-ounce can of crushed tomatoes",
      "Two 15-ounce cans of beans, drained",
      "One and a half cups of stock or the bone broth from Issue #26",
      "Salt and pepper",
      "A Dutch oven",
      "An instant-read thermometer",
    ],
    method: [
      { h: "Fat first.", t: "Render the bacon or brown the pork in the Dutch oven. Venison has almost no fat of its own." },
      { h: "Brown, don't steam.", t: "Add the venison in two batches and let it brown before you break it up." },
      { h: "Build the base.", t: "Cook the onion and pepper until soft. Add the garlic, tomato paste, and spices and stir for a minute to wake them up." },
      { h: "Simmer low.", t: "Add the tomatoes, beans, and stock. Cover partway and simmer on low for one to two hours, stirring now and then." },
      { h: "Finish it.", t: "Taste for salt. Top with cheese, onion, or sour cream." },
    ],
    note: "Doneness and safety note: ground venison needs to hit 160 degrees, and a long simmer gets it there easily. Cool leftovers in shallow containers and get them in the fridge within two hours. Eat within three to four days or freeze, and reheat to 165.",
    status: "published",
    updatedAt: "2026-12-13T15:00:00.000Z",
  },
  {
    id: "recipe-christmas-roast-duck",
    slug: "christmas-roast-duck",
    title: "Christmas Roast Duck",
    lede: "This is what those plucked birds from Issue #23 were made for. Figure one mallard for two people, or one teal each.",
    need: [
      "Two plucked mallards (or four teal)",
      "Salt and pepper",
      "One tablespoon of oil",
      "One orange, quartered",
      "A few sprigs of thyme",
      "One minced shallot",
      "Half a cup of stock or the bone broth from Issue #26",
      "A third of a cup of cranberry sauce",
      "One tablespoon of butter",
      "A cast-iron skillet",
      "An instant-read thermometer",
    ],
    method: [
      { h: "Prep the birds.", t: "Check for shot, pat them very dry, rub with oil, and salt well. Tuck orange and thyme inside. Let them sit out while the oven heats to 450 degrees, about 30 minutes." },
      { h: "Roast hot.", t: "Set them breast-side up in the skillet. Start checking teal at 10 minutes and mallards at 18." },
      { h: "Rest, then carve.", t: "Give teal 5 minutes and mallards 10. Discard the orange and thyme." },
      { h: "Finish the legs.", t: "If the legs lag behind, cut them off and put them back in the oven until they hit 165." },
      { h: "Make the sauce.", t: "Pour off most of the fat. Soften the shallot in the skillet, add the stock and cranberry sauce, simmer until it thickens, and stir in the butter. The handle is hot, so use a mitt." },
    ],
    note: "Doneness and safety note: USDA guidance for game birds is 165 degrees, breast and legs, and that takes longer than the starting times above. Many hunters pull the breast earlier and serve it pink, but cook it to 165 for kids, older folks, or anyone pregnant or with a weak immune system. Warn the table about stray pellets, and refrigerate leftovers within two hours.",
    status: "published",
    updatedAt: "2026-12-20T15:00:00.000Z",
  },
];

export const extraLocals: Omit<LocalListing, "state" | "region">[] = [
  {
    id: "local-sporting",
    slug: "north-valley-sporting",
    group: "Shops",
    name: "North Valley Sporting",
    where: "Chico · Licenses, ammo, boots",
    desc: "The counter that will tell you if the non-lead load is actually in stock before you drive over.",
    body: `A working shop, not a showroom. Licenses, boots, shotshells, and someone who hunts the same weekends you do. Call before you need a specific copper load on a Friday. They will not invent inventory.

We send people here for the unglamorous stuff: HIP questions, a vest that fits, a knife that is sharp out of the box.`,
    image: "https://images.unsplash.com/photo-1556911220-bff31c812dfe?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    featured: false,
    status: "published",
    updatedAt: now,
  },
  {
    id: "local-turkey",
    slug: "feather-river-turkey",
    group: "Guides & Outfitters",
    name: "Feather River Turkey Co.",
    where: "Sacramento Valley benches · Spring turkey",
    desc: "Small spring camps on river-bottom birds. They cap the guns and they mean it.",
    body: `Two hunters, not a convoy. They roost the afternoon before and they will cancel a setup rather than educate the flock. If you want a guaranteed bird and a photo line, this is the wrong list.

Good fit for someone who has called a little and wants a ridge that is not the public one everyone already burned.`,
    image: "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    featured: false,
    status: "published",
    updatedAt: now,
  },
  {
    id: "local-redbluff",
    slug: "red-bluff-game-processing",
    group: "Meat Processors",
    name: "Red Bluff Game Processing",
    where: "Red Bluff · Deer and pig",
    desc: "Drop-off with a rail that fills in rifle week. Ask for the cut list before you are standing at the counter.",
    body: `They want it cool, reasonably clean, and tagged the way the state expects. Sausage and steaks are the work they are known for. Call the week before opener if you drew a tag and you already know you will not be breaking it down at home.

If you show up at 4 p.m. on Sunday of opening weekend, you are in a line. Plan like you know that.`,
    image: "https://images.unsplash.com/photo-1556910103-1c027450aa1d?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    featured: false,
    status: "published",
    updatedAt: now,
  },
  {
    id: "local-lassen",
    slug: "lassen-high-country",
    group: "Guides & Outfitters",
    name: "Lassen High Country",
    where: "Lassen approaches · Scouting trips",
    desc: "Pack-in scouting for hunters who drew a tag and have one weekend to learn the mountain.",
    body: `They are not going to shoot it for you. They will walk you the drainages, show you the water that is still there in August, and tell you which road a sedan should not attempt.

Book early. A drawn tag in June is not a plan in September if you wait until the campgrounds are full.`,
    image: "https://images.unsplash.com/photo-1469474968028-56623f02e42e?fm=jpg&q=60&w=1600&auto=format&fit=crop",
    featured: true,
    status: "published",
    updatedAt: now,
  },
];

export const extraMarket: Omit<MarketListing, "state" | "region">[] = [
  {
    id: "mkt-decoys",
    cat: "Decoys",
    where: "Yuba City",
    title: "Two dozen mallard floaters + bag",
    desc: "Worked three seasons. A few with chipped paint. No holes. Bags included.",
    price: "$180",
    status: "published",
    updatedAt: now,
  },
  {
    id: "mkt-waders",
    cat: "Marsh",
    where: "Chico",
    title: "Breathable chest waders, size 11",
    desc: "One season, patched once at the knee. Boots are felt, if your refuge allows them.",
    price: "$90",
    status: "published",
    updatedAt: now,
  },
  {
    id: "mkt-kennel",
    cat: "Dogs",
    where: "Orland",
    title: "Started Lab, 18 months, sits",
    desc: "Force-fetch started, honest on marks, not finished on blinds. Owner is moving. Meet the dog before you talk price.",
    price: "Ask",
    status: "published",
    updatedAt: now,
  },
];

export const extraBoard: Omit<BoardItem, "state" | "region">[] = [
  {
    id: "board-turkey",
    label: "Spring turkey",
    detail: "Separate from fall. Methods and dates are not the deer rules. Read the current window before you buy a call.",
    kind: "watch",
    status: "published",
    updatedAt: now,
  },
  {
    id: "board-quail",
    label: "Quail",
    detail: "Foothill coveys. Confirm the zone split on the Board each fall — early and late are not the same hunt.",
    kind: "watch",
    status: "published",
    updatedAt: now,
  },
  {
    id: "board-pheasant",
    label: "Pheasant",
    detail: "Valley season. Public fields get walked hard by noon Saturday. Non-lead shot.",
    kind: "watch",
    status: "published",
    updatedAt: now,
  },
  {
    id: "board-archery",
    label: "Archery deer",
    detail: "Hot, early, and zone-specific. The tag in your pocket is the only zone that matters that morning.",
    kind: "open",
    status: "published",
    updatedAt: now,
  },
];

export const extraConditions: ConditionStat[] = [
  { id: "c-valley", label: "Valley temp at shoot light", value: "58° and climbing", updatedAt: now },
  { id: "c-azone", label: "A-zone access", value: "Gates open · check fire map", updatedAt: now },
];
