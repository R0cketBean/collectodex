import { useCallback } from 'react';
import { useFeedback } from '../context/FeedbackContext';
import { addWish, removeWishes, restoreWishes, wishKey, type NewWish } from '../utils/wishlist';
import { updateWishlist } from './useWishlist';

/** Wünsche setzen und entfernen, mit Meldung und „Rückgängig“. */
export const useWishActions = () => {
  const { notify } = useFeedback();

  const add = useCallback(
    (wish: NewWish) => {
      updateWishlist((list) => addWish(list, wish));
      notify(`„${wish.name}“ steht auf der Wunschliste`);
    },
    [notify]
  );

  /** Entfernt Wünsche und liefert die Funktion zum Zurücknehmen. */
  const take = useCallback((keys: string[]) => {
    let undo = () => {};
    updateWishlist((before) => {
      undo = () => updateWishlist((list) => restoreWishes(list, before, keys));
      return removeWishes(before, keys);
    });
    return () => undo();
  }, []);

  const remove = useCallback(
    (wishes: Array<Pick<NewWish, 'cardId' | 'lang' | 'variant' | 'name'>>) => {
      if (wishes.length === 0) return;
      const undo = take(wishes.map(wishKey));
      notify(`„${wishes[0].name}“ von der Wunschliste genommen`, { undo });
    },
    [notify, take]
  );

  return { add, remove, take };
};
