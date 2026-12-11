import EVENT from '../firebase-functions/event-config.json';
import {PHOTO} from './template-model';

export function studioGiftPhoto(gift, bundledPhoto) {
  const source = gift.photo || gift.image || EVENT.products.find(product => product.id === gift.id)?.image;
  return source === PHOTO ? bundledPhoto || source : source;
}
