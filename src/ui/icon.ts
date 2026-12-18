import { Component, input } from '@angular/core'
import {
  LucideMapPin,
  LucideMap,
  LucideList,
  LucidePlus,
  LucideMinus,
  LucideX,
  LucideWavesHorizontal,
  LucideConstruction,
  LucideHouseHeart,
  LucideLifeBuoy,
  LucideInfo,
  LucideClock,
  LucideCalendarDays,
  LucideSearch,
  LucideSlidersHorizontal,
  LucideChevronRight,
  LucideChevronDown,
  LucideArrowLeft,
  LucideArrowUpRight,
  LucideLink,
  LucideCheck,
  LucidePhone,
  LucideMaximize,
  LucideLayers,
  LucideLocateFixed,
  LucideHistory,
  LucideShieldCheck,
  LucideTriangleAlert,
  LucideLock,
  LucideNotebookText,
  LucideUser,
  LucideSend,
  LucideShare,
  LucideCloudRain,
  LucideArrowDownUp,
  LucideLandmark,
  LucideArchive,
  LucideLogOut,
  LucideRefreshCw,
} from '@lucide/angular'

@Component({
  selector: 'mc-icon',
  imports: [
    LucideMapPin,
    LucideMap,
    LucideList,
    LucidePlus,
    LucideMinus,
    LucideX,
    LucideWavesHorizontal,
    LucideConstruction,
    LucideHouseHeart,
    LucideLifeBuoy,
    LucideInfo,
    LucideClock,
    LucideCalendarDays,
    LucideSearch,
    LucideSlidersHorizontal,
    LucideChevronRight,
    LucideChevronDown,
    LucideArrowLeft,
    LucideArrowUpRight,
    LucideLink,
    LucideCheck,
    LucidePhone,
    LucideMaximize,
    LucideLayers,
    LucideLocateFixed,
    LucideHistory,
    LucideShieldCheck,
    LucideTriangleAlert,
    LucideLock,
    LucideNotebookText,
    LucideUser,
    LucideSend,
    LucideShare,
    LucideCloudRain,
    LucideArrowDownUp,
    LucideLandmark,
    LucideArchive,
    LucideLogOut,
    LucideRefreshCw,
  ],
  host: { 'aria-hidden': 'true' },
  template: ` @switch (name()) {
    @case ('pin') {
      <svg lucideMapPin></svg>
    }
    @case ('map') {
      <svg lucideMap></svg>
    }
    @case ('list') {
      <svg lucideList></svg>
    }
    @case ('plus') {
      <svg lucidePlus></svg>
    }
    @case ('minus') {
      <svg lucideMinus></svg>
    }
    @case ('x') {
      <svg lucideX></svg>
    }
    @case ('water') {
      <svg lucideWavesHorizontal></svg>
    }
    @case ('road') {
      <svg lucideConstruction></svg>
    }
    @case ('support') {
      <svg lucideHouseHeart></svg>
    }
    @case ('help') {
      <svg lucideLifeBuoy></svg>
    }
    @case ('info') {
      <svg lucideInfo></svg>
    }
    @case ('clock') {
      <svg lucideClock></svg>
    }
    @case ('calendar') {
      <svg lucideCalendarDays></svg>
    }
    @case ('search') {
      <svg lucideSearch></svg>
    }
    @case ('filter') {
      <svg lucideSlidersHorizontal></svg>
    }
    @case ('right') {
      <svg lucideChevronRight></svg>
    }
    @case ('down') {
      <svg lucideChevronDown></svg>
    }
    @case ('back') {
      <svg lucideArrowLeft></svg>
    }
    @case ('out') {
      <svg lucideArrowUpRight></svg>
    }
    @case ('link') {
      <svg lucideLink></svg>
    }
    @case ('check') {
      <svg lucideCheck></svg>
    }
    @case ('phone') {
      <svg lucidePhone></svg>
    }
    @case ('expand') {
      <svg lucideMaximize></svg>
    }
    @case ('layers') {
      <svg lucideLayers></svg>
    }
    @case ('locate') {
      <svg lucideLocateFixed></svg>
    }
    @case ('history') {
      <svg lucideHistory></svg>
    }
    @case ('shield') {
      <svg lucideShieldCheck></svg>
    }
    @case ('alert') {
      <svg lucideTriangleAlert></svg>
    }
    @case ('login') {
      <svg lucideLock></svg>
    }
    @case ('news') {
      <svg lucideNotebookText></svg>
    }
    @case ('user') {
      <svg lucideUser></svg>
    }
    @case ('send') {
      <svg lucideSend></svg>
    }
    @case ('share') {
      <svg lucideShare></svg>
    }
    @case ('rain') {
      <svg lucideCloudRain></svg>
    }
    @case ('sort') {
      <svg lucideArrowDownUp></svg>
    }
    @case ('flag') {
      <svg lucideLandmark></svg>
    }
    @case ('archive') {
      <svg lucideArchive></svg>
    }
    @case ('exit') {
      <svg lucideLogOut></svg>
    }
    @case ('refresh') {
      <svg lucideRefreshCw></svg>
    }
  }`,
})
export class Icon {
  name = input.required<string>()
}
