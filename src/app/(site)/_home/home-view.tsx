import type { HomeData } from "@/features/homepage/data";
import { Arrival } from "@/experience/chapters/arrival";
import { AtAGlance } from "@/experience/chapters/at-a-glance";
import { BookingDirect } from "@/experience/chapters/booking-direct";
import { Collection } from "@/experience/chapters/collection";
import { CollectionSoon } from "@/experience/chapters/collection-soon";
import { Day } from "@/experience/chapters/day";
import { Details } from "@/experience/chapters/details";
import { FloorPlan } from "@/experience/chapters/floor-plan";
import { GuestWords } from "@/experience/chapters/guest-words";
import { Manifesto } from "@/experience/chapters/manifesto";
import { Neighbourhood } from "@/experience/chapters/neighbourhood";
import { Preloader } from "@/experience/chapters/preloader";
import { Reserve } from "@/experience/chapters/reserve";
import { SiteFooter } from "@/experience/chapters/site-footer";

/**
 * The homepage, chapter by chapter. Every chapter renders complete markup on the
 * server (this IS the static tier), then layers its motion on top in the browser.
 * Chapter numbers run in sequence over the chapters actually shown.
 */
export function HomeView({ data }: { data: HomeData }) {
  let n = 1; // The Arrival is always chapter 01.
  const next = () => ++n;
  return (
    <main>
      {/* How far down the page you are: a hairline across the top (CSS only, motion tiers). */}
      <div aria-hidden className="scroll-progress" />
      {data.preloader.enabled && !data.preview ? <Preloader hero={data.arrival.hero} fragments={data.preloader.fragments} /> : null}
      <Arrival headline={data.arrival.headline} kicker={data.arrival.kicker} hero={data.arrival.hero} preview={data.preview} />
      {data.manifesto.enabled ? <Manifesto index={next()} lines={data.manifesto.lines} background={data.manifesto.background} /> : null}
      {data.glance.enabled ? (
        <AtAGlance
          index={next()}
          title={data.glance.title}
          residences={data.glance.residences}
          maxGuests={data.glance.maxGuests}
          fromNightlyPaise={data.glance.fromNightlyPaise}
          checkIn={data.glance.checkIn}
          names={data.glance.names}
        />
      ) : null}
      {data.collection.enabled ? <Collection index={next()} title={data.collection.title} intro={data.collection.intro} units={data.collection.units} /> : null}
      {data.collection.comingSoon ? <CollectionSoon index={next()} title={data.collection.title} count={data.collection.comingSoon} contactable={Boolean(data.footer.phone || data.footer.whatsapp || data.footer.email)} /> : null}
      {data.day.enabled ? <Day index={next()} title={data.day.title} moments={data.day.moments} /> : null}
      {data.details.enabled ? <Details index={next()} data={data.details} /> : null}
      {data.floorPlan ? <FloorPlan index={next()} title={data.floorPlanTitle} intro={data.floorPlanIntro} plan={data.floorPlan} /> : null}
      {data.neighbourhood.enabled ? <Neighbourhood index={next()} data={data.neighbourhood} /> : null}
      {data.guestWords.enabled ? <GuestWords index={next()} title={data.guestWords.title} reviews={data.guestWords.reviews} /> : null}
      <BookingDirect index={next()} holdMinutes={data.promise.holdMinutes} />
      {data.reserve.enabled ? <Reserve index={next()} line={data.reserve.line} background={data.reserve.background} maxGuests={data.reserve.maxGuests} /> : null}
      <SiteFooter data={data.footer} />
    </main>
  );
}
