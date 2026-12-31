/** Compare page of the in-browser mock: a fixed answer, whatever list is pasted. */
import { ApiError } from '@/api/client';
import type { RankedRelease, ReleaseGrade, ReleaseGradeName, ReleaseRankRequest, ReleaseRanking } from '@/api/types';

const grade = (g: ReleaseGradeName, label: string, note: string): ReleaseGrade => ({ grade: g, label, note });

const releases: RankedRelease[] = [
  {
    id: 0,
    name: 'The.Quiet.Meridian.2019.2160p.WEB-DL.DV.HDR10+.DDP5.1.Atmos.H265.MP4-GRP',
    size_gb: 18.27,
    picture: grade('best', '4K, HEVC, Dolby Vision + HDR10+', 'Dolby Vision with HDR10 underneath, which makes it Profile 8.'),
    sound: grade('best', 'DD+ 5.1 Atmos', 'Atmos that works everywhere, at a steady volume.'),
    quality_size: grade('skip', '18.27 GB', 'More than about 7 GB.'),
    quality_plus_size: grade('best', '18.27 GB', 'Right in the 12–20 GB for Quality+.'),
    problem: null,
    notes: ['It’s an MP4. The cheat sheet prefers MKV.'],
  },
  {
    id: 1,
    name: 'The.Quiet.Meridian.2019.1080p.WEBRip.10Bit.DDP5.1.x265-GRP',
    size_gb: 2.18,
    picture: grade('okay', '1080p, HEVC 10-bit', '1080p in 10-bit: the best of the 1080p kinds.'),
    sound: grade('good', 'DD+ 5.1', 'Steady volume.'),
    quality_size: grade('good', '2.18 GB', 'Fits in about 7 GB.'),
    quality_plus_size: grade('okay', '2.18 GB', 'Fine for its kind, but Quality+ calls for 4K HDR at 12–20 GB.'),
    problem: null,
    notes: [],
  },
  {
    id: 2,
    name: 'The.Quiet.Meridian.2019.1080p.CAM.x264-GRP',
    size_gb: 3.52,
    picture: grade('okay', '1080p, H.264', '1080p without HDR.'),
    sound: grade('unknown', 'Not in the name', 'The name doesn’t say which sound format it has.'),
    quality_size: grade('good', '3.52 GB', 'Fits in about 7 GB.'),
    quality_plus_size: grade('okay', '3.52 GB', 'Fine for its kind, but Quality+ calls for 4K HDR at 12–20 GB.'),
    problem: 'Filmed off a cinema screen.',
    notes: [],
  },
];

export function rankReleases(req: ReleaseRankRequest): ReleaseRanking {
  if (!/\d{3,4}p|4k/i.test(req.text)) throw new ApiError(422, 'no releases found in that text', 'no releases found in that text', '/releases/rank');
  return {
    title: 'The Quiet Meridian',
    year: 2019,
    episodic: false,
    runtime_minutes: req.runtime_minutes ?? 124,
    runtime_from: req.runtime_minutes ? 'you' : 'found',
    releases,
    quality: { order: [1, 0, 2], pick: 1, fits: true },
    quality_plus: { order: [0, 1, 2], pick: 0, fits: true },
  };
}
