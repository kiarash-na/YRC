import { ViewTransition } from "react";
import type { Metadata } from "next";
import { ChevronLeft } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { compileMDX } from "next-mdx-remote/rsc";

import { AmbientVideo } from "@/components/ambient-video";
import { CoverImage } from "@/components/cover-image";
import { Reveal } from "@/components/reveal";
import { IMAGEKIT_URL_ENDPOINT } from "@/lib/imagekit";
import { Image } from "@/components/imagekit";
import { NewsletterSignup } from "@/components/newsletter-signup";
import { markdownOnly, mdxComponents, stripMdxComments } from "@/components/mdx";
import { PostCard } from "@/components/post-card";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/content-shared";
import { getPostBySlug, getPostSummaries } from "@/lib/posts-db";

// ISR: journal posts change rarely; admin edits revalidate on demand.
export const revalidate = 900;

/** Prerender known posts at build; new slugs render on-demand (dynamicParams default). */
export async function generateStaticParams() {
  const summaries = await getPostSummaries();
  return summaries.map((post) => ({ slug: post.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) {
    return { title: "Article not found — YRC" };
  }

  return {
    title: `${post.title} — YRC`,
    description: post.excerpt,
    openGraph: {
      title: post.title,
      description: post.excerpt,
      type: "article",
      url: `/journal/${post.slug}`,
      publishedTime: post.date,
      images: IMAGEKIT_URL_ENDPOINT
        ? [`${IMAGEKIT_URL_ENDPOINT}${post.cover}?tr=w-1200,h-630,fo-auto`]
        : undefined,
    },
  };
}

export default async function JournalPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = await getPostBySlug(slug);

  if (!post) {
    notFound();
  }

  const { content } = await compileMDX({
    source: stripMdxComments(post.content),
    components: mdxComponents,
    options: { mdxOptions: markdownOnly },
  });

  // Clips get a still from the same post (ImageKit video thumbnails are
  // unavailable on this account), else the cover.
  const highlightPoster =
    post.highlights?.find((media) => media.type === "image")?.src ?? post.cover;

  const related = (await getPostSummaries())
    .filter((p) => p.slug !== slug)
    .slice(0, 3);

  return (
    <main id="main" className="flex-1">
      <div className="yrc-read-progress" aria-hidden="true" />
      <section className="bg-background py-32">
        <div className="container">
          <div className="mx-auto flex max-w-6xl flex-col gap-16">
            <div className="relative flex flex-col justify-between gap-10 lg:flex-row lg:gap-16">
              {/* data-cookie-notice-avoid: at lg+ the cookie note sits right of this sticky aside. */}
              <aside
                data-cookie-notice-avoid
                className="yrc-hero-in top-10 h-fit flex-shrink-0 lg:sticky lg:w-[300px] xl:w-[400px]"
              >
                <Link
                  className="mb-7 flex w-fit items-center gap-1 font-medium text-muted-foreground transition-colors hover:text-primary"
                  href="/journal"
                >
                  <ChevronLeft className="size-4" />
                  Back to Journal
                </Link>
                <div className="mb-6 flex flex-wrap gap-2">
                  {post.tags.map((tag) => (
                    <Badge
                      key={tag}
                      variant="secondary"
                      className="text-caption h-auto rounded-md px-2.5 py-1 font-bold tracking-[0.2em] uppercase"
                    >
                      {tag}
                    </Badge>
                  ))}
                </div>
                <h1 className="text-h2 mb-7 text-balance md:text-h1">
                  {post.title}
                </h1>
                <p className="text-body-small mb-8 text-muted-foreground md:text-body">
                  {post.excerpt}
                </p>
                <div className="flex items-center gap-3 border-t border-border pt-6">
                  <div className="flex size-9 items-center justify-center rounded-full bg-primary text-caption font-bold text-primary-foreground">
                    Y
                  </div>
                  <div>
                    <p className="text-body-small font-semibold">
                      {post.author}
                    </p>
                    <p className="text-caption text-muted-foreground">
                      {formatDate(post.date)}
                    </p>
                  </div>
                </div>
              </aside>

              <article className="min-w-0 flex-1">
                <ViewTransition name={`post-cover-${post.slug}`} share="yrc-morph" default="none">
                  <div className="relative mb-12 aspect-video w-full overflow-hidden rounded-xl border border-border bg-muted">
                    <CoverImage
                      src={post.cover}
                      alt={post.title}
                      sizes="(min-width: 1280px) 720px, (min-width: 1024px) 60vw, 100vw"
                      className="object-cover object-center grayscale transition-[filter] duration-500 hover:filter-none active:filter-none"
                    />
                  </div>
                </ViewTransition>

                <div className="flex flex-col">{content}</div>
              </article>
            </div>

            {post.highlights && post.highlights.length > 0 && (
              <div className="flex flex-col gap-12 border-t border-border pt-16">
                <div className="flex max-w-xl flex-col gap-7">
                  <p className="text-caption font-bold tracking-[0.3em] text-muted-foreground uppercase">
                    Highlights
                  </p>
                  <h2 className="text-h2 md:text-h1">Moments from the run</h2>
                </div>

                <Reveal className="yrc-stagger grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {post.highlights.map((media) => (
                    <div
                      key={media.src}
                      className="relative aspect-[4/5] w-full overflow-hidden rounded-xl border border-border bg-muted"
                    >
                      {media.type === "image" ? (
                        <Image
                          src={media.src}
                          alt={`${post.title} highlight`}
                          fill
                          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                          className="object-cover object-center grayscale transition-[filter] duration-500 hover:filter-none active:filter-none"
                        />
                      ) : (
                        <AmbientVideo
                          src={media.src}
                          poster={{
                            src: highlightPoster,
                            alt: `${post.title} highlight video`,
                          }}
                          sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
                          label="highlight video"
                          controls
                        />
                      )}
                    </div>
                  ))}
                </Reveal>
              </div>
            )}

            {related.length > 0 && (
              <div className="flex flex-col gap-12 border-t border-border pt-16">
                <div className="flex max-w-xl flex-col gap-7">
                  <p className="text-caption font-bold tracking-[0.3em] text-muted-foreground uppercase">
                    Related Stories
                  </p>
                  <h2 className="text-h2 md:text-h1">Keep reading</h2>
                </div>

                <Reveal className="yrc-stagger flex flex-wrap justify-center gap-6">
                  {related.map((relatedPost) => (
                    <PostCard
                      key={relatedPost.slug}
                      post={relatedPost}
                      morph
                      className="sm:max-w-[calc(50%-0.75rem)] lg:max-w-[calc(33.333%-1rem)]"
                    />
                  ))}
                </Reveal>
              </div>
            )}
          </div>
        </div>
      </section>
      <NewsletterSignup />
    </main>
  );
}
