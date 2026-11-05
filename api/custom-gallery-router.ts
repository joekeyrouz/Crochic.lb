import { asc, desc, eq } from "drizzle-orm";
import { createRouter, publicQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { customGalleryImages } from "@db/schema";

export const customGalleryRouter = createRouter({
  published: publicQuery.query(async () => {
    const images = await getDb().query.customGalleryImages.findMany({
      where: eq(customGalleryImages.isPublished, true),
      orderBy: [
        asc(customGalleryImages.sortOrder),
        desc(customGalleryImages.createdAt),
      ],
      columns: {
        id: true,
        title: true,
        description: true,
      },
    });

    return images.map((image) => ({
      ...image,
      imageUrl: `/api/custom-gallery-images/${image.id}`,
    }));
  }),
});
