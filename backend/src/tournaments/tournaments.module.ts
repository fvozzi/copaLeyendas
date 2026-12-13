import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Court } from '../courts/court.entity';
import { VenueLeaderAssignment } from '../courts/venue-leader-assignment.entity';
import { Venue } from '../courts/venue.entity';
import { Locality } from '../localities/locality.entity';
import { Player } from '../players/player.entity';
import { TournamentPlayerAssignment } from '../players/tournament-player-assignment.entity';
import { PairRegistration } from '../registrations/pair-registration.entity';
import { RegistrationAccessGrant } from '../registrations/registration-access-grant.entity';
import { RegistrationsModule } from '../registrations/registrations.module';
import { PlayerPortalService } from './player-portal.service';
import { PlayerPushSubscription } from './player-push-subscription.entity';
import { PublicTournamentsController } from './public-tournaments.controller';
import { TournamentCategory } from './tournament-category.entity';
import { TournamentMatch } from './tournament-match.entity';
import { TournamentQueryService } from './tournament-query.service';
import { TournamentRegistrationAttendance } from './tournament-registration-attendance.entity';
import { TournamentScheduleSlot } from './tournament-schedule-slot.entity';
import { TournamentVenuePdfService } from './tournament-venue-pdf.service';
import { TournamentVenueRosterService } from './tournament-venue-roster.service';
import { TournamentZoneVenuePlan } from './tournament-zone-venue-plan.entity';
import { Tournament } from './tournament.entity';
import { TournamentsController } from './tournaments.controller';
import { TournamentsService } from './tournaments.service';
import { ZoneEntry } from './zone-entry.entity';
import { Zone } from './zone.entity';

@Module({
  imports: [
    RegistrationsModule,
    TypeOrmModule.forFeature([
      Tournament, TournamentCategory, Zone, ZoneEntry, TournamentMatch, TournamentScheduleSlot,
      Court, Venue, VenueLeaderAssignment, PairRegistration, RegistrationAccessGrant, Locality,
      Player, TournamentPlayerAssignment, TournamentRegistrationAttendance, TournamentZoneVenuePlan,
      PlayerPushSubscription,
    ]),
  ],
  controllers: [TournamentsController, PublicTournamentsController],
  providers: [TournamentsService, TournamentQueryService, TournamentVenuePdfService, TournamentVenueRosterService, PlayerPortalService],
  exports: [TypeOrmModule],
})
export class TournamentsModule {}
