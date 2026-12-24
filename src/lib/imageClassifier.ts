import type { MobileNet } from '@tensorflow-models/mobilenet';
import { normalizeTag } from './tags';

/**
 * On-device image recognition for automatic tags.
 *
 * The MobileNet v2 graph model is bundled under `public/models/mobilenet_v2`
 * (Apache-2.0, converted from TensorFlow Hub's ImageNet classifier), so
 * classification works offline and no photo ever leaves the browser. The
 * TensorFlow.js runtime is loaded lazily the first time an image needs tags.
 */

const MODEL_URL = `${import.meta.env.BASE_URL}models/mobilenet_v2/model.json`;
const TOP_K = 5;
const MIN_PROBABILITY = 0.12;
const MAX_TAGS = 3;

let classifierPromise: Promise<MobileNet> | null = null;
let classifyQueue: Promise<unknown> = Promise.resolve();

async function createClassifier(): Promise<MobileNet> {
  const [tf, mobilenet] = await Promise.all([
    import('@tensorflow/tfjs-core'),
    import('@tensorflow-models/mobilenet'),
    import('@tensorflow/tfjs-backend-webgl'),
    import('@tensorflow/tfjs-backend-cpu'),
  ]);

  const loadWith = async (backend: 'webgl' | 'cpu') => {
    await tf.setBackend(backend);
    await tf.ready();
    return mobilenet.load({
      version: 2,
      alpha: 1.0,
      modelUrl: MODEL_URL,
      // The bundled graph expects pixels normalized to [0, 1].
      inputRange: [0, 1],
    });
  };

  try {
    return await loadWith('webgl');
  } catch (error) {
    console.warn('WebGL image tagging unavailable, using CPU', error);
    return loadWith('cpu');
  }
}

function getClassifier(): Promise<MobileNet> {
  if (!classifierPromise) {
    classifierPromise = createClassifier().catch((error) => {
      classifierPromise = null;
      throw error;
    });
  }
  return classifierPromise;
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const run = classifyQueue.then(task, task);
  classifyQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => resolve(image);
    image.onerror = () =>
      reject(new Error('Could not load that image for tagging.'));
    image.src = src;
  });
}

/**
 * Turn the 1000 ImageNet class names into concise, useful note tags. Most
 * labels are already good tags; these cover synonyms, odd phrasing and common
 * groups that are nicer to filter by.
 */
const TAG_ALIASES: Record<string, string> = {
  'academic gown': 'graduation gown',
  'aircraft carrier': 'ship',
  airliner: 'airplane',
  airship: 'blimp',
  'analog clock': 'clock',
  'ballpoint': 'pen',
  'band aid': 'bandage',
  'beach wagon': 'car',
  'beer bottle': 'beer',
  'beer glass': 'beer',
  'bell cote': 'bell',
  'bicycle-built-for-two': 'bicycle',
  bikini: 'swimsuit',
  'black-and-tan coonhound': 'dog',
  'book jacket': 'book',
  bookshop: 'bookstore',
  'bullet train': 'train',
  cab: 'taxi',
  caldron: 'cauldron',
  'car wheel': 'wheel',
  'cash machine': 'atm',
  'catamaran': 'boat',
  'cellular telephone': 'phone',
  'cheeseburger': 'burger',
  clog: 'shoe',
  'clumber': 'dog',
  'cock': 'chicken',
  'comic book': 'comic',
  'computer keyboard': 'keyboard',
  'container ship': 'ship',
  convertible: 'car',
  'cowboy boot': 'boots',
  'cowboy hat': 'cowboy hat',
  'crash helmet': 'helmet',
  'crock pot': 'slow cooker',
  'crossword puzzle': 'puzzle',
  'desktop computer': 'computer',
  'dial telephone': 'phone',
  'digital clock': 'clock',
  'digital watch': 'watch',
  'dining table': 'table',
  dishwasher: 'dishwasher',
  'dutch oven': 'dutch oven',
  'electric locomotive': 'train',
  'espresso maker': 'coffee',
  espresso: 'coffee',
  'face powder': 'makeup',
  'fire engine': 'fire truck',
  'folding chair': 'chair',
  'football helmet': 'helmet',
  'four-poster': 'bed',
  'french loaf': 'bread',
  'frying pan': 'pan',
  'garbage truck': 'truck',
  'gasmask': 'gas mask',
  'golfcart': 'golf cart',
  'granny smith': 'apple',
  'hand blower': 'hair dryer',
  'hand-held computer': 'phone',
  'hard disc': 'hard drive',
  'head cabbage': 'cabbage',
  'hen': 'chicken',
  'home theater': 'home cinema',
  'horse cart': 'cart',
  'hotdog': 'hot dog',
  'ice lolly': 'popsicle',
  'jack-o\'-lantern': 'pumpkin',
  jean: 'jeans',
  'jinrikisha': 'rickshaw',
  'lakeside': 'lake',
  'lifeboat': 'boat',
  limousine: 'car',
  loafer: 'shoe',
  maillot: 'swimsuit',
  'milk can': 'milk can',
  'miniature poodle': 'dog',
  'minibus': 'bus',
  minivan: 'car',
  'mobile home': 'camper',
  'model t': 'car',
  'moped': 'scooter',
  'mosquito net': 'mosquito net',
  'motor scooter': 'scooter',
  'mountain bike': 'bicycle',
  'mountain tent': 'tent',
  'moving van': 'truck',
  'notebook': 'laptop',
  'oxygen mask': 'mask',
  pajama: 'pajamas',
  'passenger car': 'train car',
  'pay-phone': 'phone',
  'pencil box': 'pencil case',
  'pickup': 'pickup truck',
  'polaroid camera': 'camera',
  'police van': 'police car',
  'pop bottle': 'soda bottle',
  'potpie': 'pie',
  'promontory': 'cliff',
  'recreational vehicle': 'camper',
  'red wine': 'wine',
  'reflex camera': 'camera',
  'rock beauty': 'fish',
  'rubber eraser': 'eraser',
  'running shoe': 'sneaker',
  'sandbar': 'beach',
  'school bus': 'bus',
  'schooner': 'boat',
  'seashore': 'beach',
  'shih-tzu': 'dog',
  'shoe shop': 'shoe store',
  'space bar': 'keyboard',
  'speedboat': 'boat',
  'sports car': 'car',
  'steam locomotive': 'train',
  'steel arch bridge': 'bridge',
  'streetcar': 'tram',
  'studio couch': 'couch',
  sunglass: 'sunglasses',
  'suspension bridge': 'bridge',
  'swimming trunks': 'swim trunks',
  'table lamp': 'lamp',
  'tape player': 'tape player',
  'teddy': 'teddy bear',
  'toilet tissue': 'toilet paper',
  'toyshop': 'toy store',
  'trailer truck': 'truck',
  'trench coat': 'coat',
  'trolleybus': 'bus',
  'typewriter keyboard': 'keyboard',
  'vacuum': 'vacuum cleaner',
  'warplane': 'airplane',
  'water bottle': 'water bottle',
  'web site': 'website',
  'whiskey jug': 'whiskey',
  'window screen': 'screen',
  'window shade': 'window blind',
  'windsor tie': 'tie',
  'wine bottle': 'wine',
  'yellow lady\'s slipper': 'flower',
};

/** Dog breed class names that should become the useful generic tag `dog`. */
const DOG_LABEL =
  /\b(affenpinscher|airedale|appenzeller|australian terrier|basenji|basset|beagle|blenheim|bloodhound|bluetick|border collie|borzoi|boston bull|bouvier des flandres|boxer|briard|cairn|cardigan welsh corgi|chesapeake|chihuahua|chow|clumber|collie|coonhound|corgi|dachshund|dalmatian|dandie|deerhound|doberman|elkhound|entlebucher|eskimo dog|foxhound|fox terrier|french bulldog|giant schnauzer|golden retriever|gordon setter|great dane|great pyrenees|greater swiss mountain dog|greyhound|griffon|groenendael|hound|husky|ibizan|irish setter|irish terrier|irish water spaniel|irish wolfhound|italian greyhound|keeshond|kelpie|kerry blue|komondor|kuvasz|labrador|lakeland|leonberg|lhasa|malamute|malinois|maltese|mastiff|mexican hairless|miniature pinscher|miniature poodle|miniature schnauzer|newfoundland|norfolk|norwich|otterhound|papillon|pekinese|pembroke|pinscher|pointer|pomeranian|poodle|pug|redbone|retriever|rhodesian|rottweiler|saint bernard|saluki|samoyed|schipperke|scotch terrier|scottish deerhound|sealyham|setter|sheepdog|shepherd|shetland|shih-tzu|siberian husky|silky terrier|soft-coated wheaten|spaniel|staffordshire|standard poodle|standard schnauzer|tibetan mastiff|tibetan terrier|toy poodle|toy terrier|vizsla|walker hound|weimaraner|welsh springer|west highland|wheaten terrier|whippet|wire-haired|yorkshire)\b|\b(african hunting dog|american staffordshire terrier|bedlington terrier|bernese mountain dog|border terrier|curly-coated retriever|english foxhound|english setter|english springer|english springer spaniel|flat-coated retriever|german shepherd|german short-haired pointer|giant schnauzer|irish setter|norwegian elkhound|scottish deerhound|staffordshire bullterrier|standard schnauzer|sussex spaniel|tibetan terrier|west highland white terrier)\b/;

const CAT_LABELS = new Set([
  'tabby',
  'tiger cat',
  'persian cat',
  'siamese cat',
  'egyptian cat',
]);

function primaryLabel(className: string): string {
  return className
    .split(',')[0]
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizedLabel(raw: string): string {
  return raw
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** Convert an ImageNet prediction label into a concise note tag. */
export function tagForImageLabel(className: string): string {
  const full = normalizedLabel(className);
  const primary = primaryLabel(className);
  if (!primary) return '';
  const alias = TAG_ALIASES[primary];
  if (alias) return normalizeTag(alias);
  if (CAT_LABELS.has(primary)) return 'cat';
  // Match the full label so "Cardigan" (the dog breed) is told apart from
  // "cardigan" (the sweater).
  if (DOG_LABEL.test(full)) return 'dog';
  return normalizeTag(primary);
}

/**
 * Classify one or more images and return up to three confident, normalized
 * tags. Returns an empty list when the model cannot be loaded or nothing is
 * recognized; auto-tagging should never block creating or editing a note.
 */
export async function detectImageTags(
  sources: readonly string[],
): Promise<string[]> {
  const unique = [...new Set(sources.filter((source) => Boolean(source)))];
  if (unique.length === 0) return [];

  try {
    const model = await getClassifier();
    return await enqueue(async () => {
      const scores = new Map<string, number>();
      for (const source of unique) {
        let image: HTMLImageElement;
        try {
          image = await loadImage(source);
        } catch (error) {
          console.warn('Skipping image tagging for unreadable image', error);
          continue;
        }
        try {
          const predictions = await model.classify(image, TOP_K);
          for (const prediction of predictions) {
            if (prediction.probability < MIN_PROBABILITY) break;
            const tag = tagForImageLabel(prediction.className);
            if (!tag) continue;
            const previous = scores.get(tag) ?? 0;
            if (prediction.probability > previous) {
              scores.set(tag, prediction.probability);
            }
          }
        } catch (error) {
          console.warn('Could not classify image', error);
        } finally {
          // Release the decoded image (the source string remains in the note).
          image.src = '';
        }
      }

      return [...scores.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, MAX_TAGS)
        .map(([tag]) => tag);
    });
  } catch (error) {
    console.warn('Image tagging is unavailable', error);
    return [];
  }
}
