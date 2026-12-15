import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  Query,
} from '@nestjs/common';
import { UserDto } from './dto/user.dto.js';
import { UserService } from './user.service.js';
import { CreateUserDto } from './dto/create-user.dto.js';
import { UpdateUserDto } from './dto/update-user.dto.js';
import GetUserFilterDto from './dto/get-users-filter.dto.js';
import { SignInDto } from './dto/sign-in.dto.js';
import { ChangeBalanceDto } from './dto/change-balance.dto.js';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}

  @Post()
  create(@Body() createUserDto: CreateUserDto): Promise<void> {
    return this.userService.create(createUserDto);
  }

  @Post('/balance')
  balance(@Body() body: ChangeBalanceDto): Promise<void> {
    return this.userService.changeBalance(body);
  }

  @Get()
  findAll(
    @Query()
    getUserFilterDto: GetUserFilterDto,
  ): Promise<{
    items: UserDto[];
    total: number;
  }> {
    return this.userService.findAll(getUserFilterDto);
  }

  @Get('/verification')
  verification(@Query() dto: SignInDto): Promise<boolean> {
    return this.userService.verification(dto);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.userService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateUserDto: UpdateUserDto) {
    return this.userService.update(id, updateUserDto);
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.userService.remove(id);
  }
}
