export const HERO_MEDIA = {
  video3: "/media/hero/herocard-3.mp4",
  poster3: "/media/hero/hero-poster-3.webp",
  textureMp4: "/media/texture/card-image.mp4",
  textureWebm: "/media/texture/card-video.webm",
};

export const BRAND_LOGOS = {
  iconBlackOnBone: "/assets/aistudio/ctrl-build-icon-black-on-bone_f8d7252a.svg",
  iconBoneOnBlack: "/assets/aistudio/ctrl-build-icon-bone-on-black_9f9fef81.svg",
  wordmarkHorizontalBlack:
    "/assets/aistudio/ctrl-build-wordmark-horizontal-black-transparent_4fad6803.svg",
  wordmarkHorizontalBone:
    "/assets/aistudio/ctrl-build-wordmark-horizontal-bone-transparent_ee32f005.svg",
  wordmarkStackedBlackOnBone:
    "/assets/aistudio/ctrl-build-wordmark-stacked-black-on-bone_c2e0640c.svg",
  wordmarkStackedBlack:
    "/assets/aistudio/ctrl-build-wordmark-stacked-black-transparent_c6449329.svg",
  wordmarkStackedBoneOnBlack:
    "/assets/aistudio/ctrl-build-wordmark-stacked-bone-on-black_bb603e0f.svg",
  wordmarkStackedBone:
    "/assets/aistudio/ctrl-build-wordmark-stacked-bone-transparent_883d9d5e.svg",
} as const;

export const COLLAGE = [
  "01.jpg",
  "02.webp",
  "03.webp",
  "04.webp",
  "05.webp",
  "06.webp",
];

export const collageSrc = (file: string) => `/media/collage/${file}`;
