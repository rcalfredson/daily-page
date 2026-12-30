// Both hydrated documents and aggregation results reach these routes. Build
// fresh objects here so schema changes cannot silently expand the API.
export function publicBlock(block) {
  const { bannerImage } = block;
  return {
    _id: block._id,
    roomId: block.roomId,
    groupId: block.groupId,
    lang: block.lang,
    title: block.title,
    description: block.description,
    content: block.content,
    tags: block.tags,
    bannerImage: bannerImage && {
      kind: bannerImage.kind,
      url: bannerImage.url,
      caption: bannerImage.caption
    },
    creator: block.creator,
    authorshipState: block.authorshipState,
    originalAuthor: block.originalAuthor,
    originalBlock: block.originalBlock,
    sourceLanguage: block.sourceLanguage,
    status: block.status,
    visibility: block.visibility,
    voteCount: block.voteCount,
    createdAt: block.createdAt,
    updatedAt: block.updatedAt,
    lockedAt: block.lockedAt,
    pinnedAt: block.pinnedAt
  };
}

export function publicTranslation({ _id, roomId, lang, title }) {
  return { _id, roomId, lang, title };
}

// Only the successful creation request receives its newly issued credential.
// Never select this representation based on the viewer of an existing Block.
export function createdBlock(block, questSubmission) {
  const { editorial } = block;
  return {
    ...publicBlock(block),
    userId: block.userId,
    editToken: block.editToken,
    audienceScope: block.audienceScope,
    translationPriority: block.translationPriority,
    editorial: editorial && {
      clusterKey: editorial.clusterKey,
      guideTitle: editorial.guideTitle,
      role: editorial.role,
      primaryPillarBlockId: editorial.primaryPillarBlockId,
      sequence: editorial.sequence,
      relatedBlockIds: editorial.relatedBlockIds
    },
    questSubmissionId: questSubmission ? String(questSubmission._id) : undefined
  };
}
