import type { ReplayDto, ReplaySegmentDto } from "@open-dpp/dto";
import type { ReplaySegment, ReplaySegments } from "../domain/replay-segments";

export class ChallengeReplayDtoMapper {
  static toReplayDto(replay: ReplaySegments): ReplayDto {
    const { segments, cutOff } = replay;
    return {
      segments: segments.map((segment) => ChallengeReplayDtoMapper.toSegmentDto(segment)),
      cutOff: cutOff
        ? { at: cutOff.at.toISOString(), tabId: cutOff.tabId, segmentId: cutOff.segmentId }
        : null,
    };
  }

  private static toSegmentDto(segment: ReplaySegment): ReplaySegmentDto {
    return {
      id: segment.id,
      tabId: segment.tabId,
      startedAt: segment.startedAt.toISOString(),
      endedAt: segment.endedAt.toISOString(),
      clockDifferenceMs: segment.clockDifferenceMs,
      bytes: segment.bytes,
      batchCount: segment.batchCount,
    };
  }
}
