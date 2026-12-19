import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { AgendaController, PublicAgendaController } from './agenda.controller';
import { AgendaEntry } from './agenda-entry.entity';
import { AgendaService } from './agenda.service';
import { EventCalendar } from './event-calendar.entity';
import { FriendlyTournament } from './friendly-tournament.entity';
import { FriendlyTournamentPhoto } from './friendly-tournament-photo.entity';

@Module({
  imports: [TypeOrmModule.forFeature([EventCalendar, AgendaEntry, FriendlyTournament, FriendlyTournamentPhoto]), AuthModule],
  controllers: [AgendaController, PublicAgendaController],
  providers: [AgendaService],
})
export class AgendaModule {}
