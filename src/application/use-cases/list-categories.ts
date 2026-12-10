import { CATEGORIES, type Category } from '../../domain/category.js';

export class ListCategories {
  execute(): readonly Category[] {
    return CATEGORIES;
  }
}
