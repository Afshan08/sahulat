import { Router } from 'express';
import mongoose from 'mongoose';
import {
  requireAuth,
  type AuthenticatedRequest,
} from '../middleware/authMiddleware.js';
import { Notification } from '../models/Notification.js';

const router = Router();

router.get('/', requireAuth, async (req: AuthenticatedRequest, res, next) => {
  try {
    const userId = req.currentUser!._id;
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ recipientId: userId })
        .sort({ createdAt: -1 })
        .limit(30),
      Notification.countDocuments({ recipientId: userId, isRead: false }),
    ]);

    res.json({ notifications, unreadCount });
  } catch (err) {
    next(err);
  }
});

router.patch(
  '/read-all',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      await Notification.updateMany(
        { recipientId: req.currentUser!._id, isRead: false },
        { $set: { isRead: true, readAt: new Date() } }
      );
      res.json({ message: 'All notifications marked as read.', unreadCount: 0 });
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  '/:id/read',
  requireAuth,
  async (req: AuthenticatedRequest, res, next) => {
    try {
      const { id } = req.params;
      if (!mongoose.isValidObjectId(id)) {
        res.status(400).json({ message: 'Invalid notification ID.' });
        return;
      }

      const notification = await Notification.findOneAndUpdate(
        { _id: id, recipientId: req.currentUser!._id },
        { $set: { isRead: true, readAt: new Date() } },
        { new: true }
      );

      if (!notification) {
        res.status(404).json({ message: 'Notification not found.' });
        return;
      }

      const unreadCount = await Notification.countDocuments({
        recipientId: req.currentUser!._id,
        isRead: false,
      });

      res.json({ notification, unreadCount });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
